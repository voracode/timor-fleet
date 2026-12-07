import { z } from "zod";
import { overtimeHours } from "@/lib/datetime/dili";
import { fromCents, multiplyCents, sumCents, toCents } from "@/lib/money";
import { isStaff } from "../actor";
import { writeAudit } from "../audit";
import { toActor, type AuthUser } from "../auth/session";
import { isUniqueViolation, type Db } from "../db";
import { Errors } from "../http";
import type { KeyValueStore } from "../kv";
import { parseObjectKey } from "../storage/keys";
import type { ObjectStorage } from "../storage/s3";
import { transitionBookingTx } from "./booking-state";
import { RENTAL_POLICY } from "./pricing";
import { assertUploaded } from "./uploads";

/** Items every handover must answer (true = present / OK). Extra items are allowed. */
export const REQUIRED_CHECKLIST = ["stnk", "spareTire", "jack", "firstAidKit"] as const;

export const handoverInput = z.object({
  type: z.enum(["CHECK_OUT", "CHECK_IN"]),
  odometer: z.number().int().min(0).max(2_000_000),
  fuelLevel: z.enum(["EMPTY", "QUARTER", "HALF", "THREE_QUARTERS", "FULL"]),
  checklist: z.record(z.string().min(1).max(40), z.boolean()).refine((c) => Object.keys(c).length <= 25, "Too many checklist items"),
  /** Body-condition photos (keys from /api/uploads/presign, purpose HANDOVER_PHOTO). */
  photoKeys: z.array(z.string().max(255)).max(12).default([]),
  /** Customer's e-signature on the rental agreement (purpose SIGNATURE, PNG). */
  signatureKey: z.string().min(1).max(255),
  /** Staff only: don't charge the overtime computed at check-in. Needs a written reason; audited. */
  waiveOvertime: z.object({ reason: z.string().trim().min(5).max(500) }).optional(),
  /** Staff only: bypass a business guard when starting/closing the rental (e.g. deposit waived). Audited. */
  override: z.object({ reason: z.string().trim().min(5).max(500) }).optional(),
  /** Start (check-out) / close (check-in) the rental in the same step. */
  advance: z.boolean().default(true),
});
export type HandoverInput = z.infer<typeof handoverInput>;

type Deps = { db: Db; kv?: KeyValueStore; storage: ObjectStorage };

/**
 * Record a check-out or check-in handover: odometer, fuel, equipment checklist, condition photos and the
 * customer's e-signature. In ONE transaction it also (optionally) moves the booking to ONGOING / COMPLETED,
 * so a failed guard (e.g. deposit not paid) leaves nothing half-done.
 *
 * Check-in also calculates overtime: every started hour past the scheduled end (after a 30-minute grace) at
 * the vehicle's overtime rate, written to bookings.overtime_fee and total_amount. Staff may waive it with a reason.
 */
export async function recordHandover(
  deps: Deps,
  user: AuthUser,
  bookingId: string,
  input: HandoverInput,
  opts: { ip?: string | null; now?: Date } = {},
) {
  const now = opts.now ?? new Date();
  const actor = toActor(user);

  const booking = await deps.db.booking.findUnique({ where: { id: bookingId }, include: { vehicle: true } });
  if (!booking) throw Errors.notFound("Booking not found");
  const assignedDriver = user.role === "DRIVER" && booking.driverId === user.id;
  if (!isStaff(actor) && !assignedDriver) throw Errors.notFound("Booking not found");
  if ((input.waiveOvertime || input.override) && !isStaff(actor)) throw Errors.forbidden("Only staff can waive or override");

  const expectedStatus = input.type === "CHECK_OUT" ? "CONFIRMED" : "ONGOING";
  if (booking.status !== expectedStatus) {
    throw Errors.conflict("INVALID_BOOKING_STATE", `A ${input.type === "CHECK_OUT" ? "check-out" : "check-in"} needs a ${expectedStatus} booking (this one is ${booking.status})`);
  }

  for (const item of REQUIRED_CHECKLIST) {
    if (!(item in input.checklist)) throw Errors.unprocessable("CHECKLIST_INCOMPLETE", `Checklist item "${item}" must be answered`);
  }

  // Keys must be ones we issued for THIS booking, and the objects must really exist.
  for (const key of input.photoKeys) {
    const p = parseObjectKey(key);
    if (!p || p.root !== "handovers" || p.file !== "photo" || p.bookingId !== bookingId) throw Errors.badRequest("Invalid photo key");
    await assertUploaded(deps.storage, key, "HANDOVER_PHOTO");
  }
  const sig = parseObjectKey(input.signatureKey);
  if (!sig || sig.root !== "handovers" || sig.file !== "signature" || sig.bookingId !== bookingId) throw Errors.badRequest("Invalid signature key");
  await assertUploaded(deps.storage, input.signatureKey, "SIGNATURE");

  const result = await deps.db.$transaction(async (tx) => {
    // Odometer can only go up.
    if (input.type === "CHECK_OUT") {
      if (input.odometer < booking.vehicle.currentOdometer) {
        throw Errors.unprocessable("ODOMETER_TOO_LOW", `Odometer is below the vehicle's last reading (${booking.vehicle.currentOdometer} km)`);
      }
    } else {
      const out = await tx.handover.findFirst({ where: { bookingId, vehicleId: booking.vehicleId, type: "CHECK_OUT" } });
      if (out && input.odometer < out.odometer) {
        throw Errors.unprocessable("ODOMETER_TOO_LOW", `Odometer is below the check-out reading (${out.odometer} km)`);
      }
    }

    let handover;
    try {
      handover = await tx.handover.create({
        data: {
          bookingId,
          vehicleId: booking.vehicleId,
          type: input.type,
          odometer: input.odometer,
          fuelLevel: input.fuelLevel,
          checklistJson: input.checklist,
          photoKeysJson: input.photoKeys,
          customerSignatureKey: input.signatureKey,
          recordedById: user.id,
          recordedAt: now,
        },
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw Errors.conflict("HANDOVER_EXISTS", "This handover was already recorded");
      throw err;
    }

    await tx.vehicle.update({ where: { id: booking.vehicleId }, data: { currentOdometer: input.odometer } });

    let overtime: { hours: number; fee: string; waived: boolean } | undefined;
    if (input.type === "CHECK_IN") {
      const hours = overtimeHours(booking.endTime, now, RENTAL_POLICY.overtimeGraceMinutes);
      const computed = multiplyCents(toCents(booking.vehicle.overtimePricePerHour.toString()), hours);
      const waived = Boolean(input.waiveOvertime) && computed > 0;
      const feeCents = waived ? 0 : computed;

      await tx.booking.update({
        where: { id: bookingId },
        data: {
          overtimeFee: fromCents(feeCents),
          totalAmount: fromCents(sumCents([toCents(booking.baseAmount.toString()), toCents(booking.extraFees.toString()), feeCents])),
        },
      });
      if (waived && input.waiveOvertime) {
        await writeAudit(tx, {
          actor,
          action: "OVERTIME_WAIVED",
          entityType: "booking",
          entityId: bookingId,
          oldValues: { overtimeFee: fromCents(computed), hours },
          newValues: { overtimeFee: "0.00", reason: input.waiveOvertime.reason },
          ip: opts.ip,
        });
      }
      overtime = { hours, fee: fromCents(feeCents), waived };
    }

    let status = booking.status;
    if (input.advance) {
      const moved = await transitionBookingTx(tx, bookingId, input.type === "CHECK_OUT" ? "ONGOING" : "COMPLETED", actor, {
        override: input.override,
        ip: opts.ip,
        now,
      });
      status = moved.booking.status;
    }

    await writeAudit(tx, {
      actor,
      action: input.type === "CHECK_OUT" ? "HANDOVER_CHECK_OUT" : "HANDOVER_CHECK_IN",
      entityType: "booking",
      entityId: bookingId,
      newValues: { handoverId: handover.id, odometer: input.odometer, fuelLevel: input.fuelLevel, photos: input.photoKeys.length },
      ip: opts.ip,
    });

    return { handoverId: handover.id, bookingStatus: status, overtime };
  });

  return result;
}
