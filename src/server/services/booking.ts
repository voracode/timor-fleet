import { randomInt } from "node:crypto";
import { z } from "zod";
import type { Booking, Payment, ServiceType, Vehicle } from "@/generated/prisma/client";
import { computeEffectiveEnd } from "@/lib/datetime/dili";
import type { AppConfig } from "../config";
import { isOverlapViolation, isUniqueViolation, type Db } from "../db";
import { Errors } from "../http";
import { safely, type KeyValueStore } from "../kv";
import type { AuthUser } from "../auth/session";
import { assertNotBlacklisted } from "./blacklist";
import { findAvailableVehicleIds } from "./availability";
import { expireStaleHolds, holdKey, vehicleLockKey } from "./holds";
import { calculateQuote } from "./pricing";
import { parseRentalWindow } from "./window";

export const createBookingInput = z.object({
  vehicleId: z.string().uuid(),
  serviceType: z.enum(["SELF_DRIVE", "WITH_DRIVER"]),
  /** ISO-8601 with offset, or Asia/Dili wall-clock like "2026-12-10T09:00". */
  start: z.string().min(10).max(40),
  end: z.string().min(10).max(40),
});
export type CreateBookingInput = z.infer<typeof createBookingInput>;

type Deps = { db: Db; kv: KeyValueStore; config: Pick<AppConfig, "holdMinutes" | "nikHashPepper"> };

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L

/** Human-friendly unique reference: TF-<yyMM>-<6 chars>, e.g. TF-2612-7K4Q9X. */
export function generateBookingCode(now: Date = new Date()): string {
  const yymm = `${String(now.getUTCFullYear()).slice(2)}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
  let suffix = "";
  for (let i = 0; i < 6; i++) suffix += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `TF-${yymm}-${suffix}`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Short per-vehicle mutex (Redis SET NX PX). It serialises concurrent checkouts for the same vehicle so
 * customers get a clean "try again" instead of racing into the DB constraint. If Redis is unreachable we
 * continue WITHOUT the mutex: correctness is guaranteed by the exclusion constraint, not by this lock.
 */
async function withVehicleMutex<T>(kv: KeyValueStore, vehicleId: string, fn: () => Promise<T>): Promise<T> {
  const key = vehicleLockKey(vehicleId);
  let token: string | null = null;
  let degraded = false;
  for (let attempt = 0; attempt < 6 && token === null && !degraded; attempt++) {
    const got = await safely<string | null | "degraded">("vehicle lock", () => kv.acquireLock(key, 10_000), "degraded");
    if (got === "degraded") degraded = true;
    else if (got) token = got;
    else await sleep(80 + Math.floor(Math.random() * 120));
  }
  if (token === null && !degraded) {
    throw Errors.conflict("VEHICLE_BUSY", "Another customer is booking this vehicle right now. Please try again in a moment.");
  }
  try {
    return await fn();
  } finally {
    if (token) await safely("vehicle unlock", () => kv.releaseLock(key, token!), false);
  }
}

/**
 * Create a PENDING_PAYMENT booking holding the vehicle for `holdMinutes` (default 15).
 *
 * Anti-double-booking layers, in order:
 *  1. Redis mutex per vehicle (above) — smooth contention, optional.
 *  2. Lazy expiry of stale holds for this vehicle, then an availability re-check inside the transaction —
 *     friendly 409 for the common case.
 *  3. The PostgreSQL exclusion constraint `bookings_no_vehicle_overlap` — the real guarantee. Two requests
 *     that slip past 1–2 (Redis down, clock skew, direct SQL) cannot both commit; the loser gets SQLSTATE 23P01
 *     which we map to the same 409.
 */
export async function createBooking(
  deps: Deps,
  user: AuthUser,
  input: CreateBookingInput,
  opts: { ip?: string | null; now?: Date } = {},
) {
  const now = opts.now ?? new Date();

  const { start, end } = parseRentalWindow(input.start, input.end, now);

  const vehicle = await deps.db.vehicle.findUnique({ where: { id: input.vehicleId } });
  if (!vehicle || vehicle.status !== "ACTIVE") throw Errors.conflict("VEHICLE_UNAVAILABLE", "This vehicle is not available");

  // Renter checks (blacklist for everyone, KYC documents for self-drive).
  const [profile, userRow] = await Promise.all([
    deps.db.customerProfile.findUnique({ where: { userId: user.id } }),
    deps.db.user.findUniqueOrThrow({ where: { id: user.id }, select: { phone: true } }),
  ]);
  await assertNotBlacklisted(deps.db, {
    userId: user.id,
    nikHash: profile?.nikHash,
    phone: userRow.phone,
    context: "booking_create",
    ip: opts.ip,
  });
  if (input.serviceType === "SELF_DRIVE" && !(profile?.ktpObjectKey && profile.simObjectKey)) {
    throw Errors.unprocessable("KYC_REQUIRED", "Upload your ID and driver's licence to book a self-drive rental");
  }

  const quote = calculateQuote(vehicle, start, end);
  const effectiveEnd = computeEffectiveEnd(end, vehicle.bufferHours);
  const lockExpiresAt = new Date(now.getTime() + deps.config.holdMinutes * 60_000);

  const booking = await withVehicleMutex(deps.kv, vehicle.id, async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        // Free the slot of any abandoned checkout first (own transaction, before ours).
        await expireStaleHolds({ db: deps.db }, { vehicleId: vehicle.id, now });

        return await deps.db.$transaction(async (tx) => {
          const free = await findAvailableVehicleIds(tx, { start, end, vehicleId: vehicle.id, now });
          if (free.length === 0) throw Errors.conflict("VEHICLE_UNAVAILABLE", "This vehicle is no longer available for the selected dates");

          return tx.booking.create({
            data: {
              bookingCode: generateBookingCode(now),
              customerId: user.id,
              vehicleId: vehicle.id,
              serviceType: input.serviceType as ServiceType,
              currency: "USD",
              timezone: "Asia/Dili",
              startTime: start,
              endTime: end,
              effectiveEndTime: effectiveEnd,
              baseAmount: quote.baseAmount,
              extraFees: quote.extraFees,
              depositAmount: quote.depositAmount,
              overtimeFee: "0.00",
              totalAmount: quote.totalAmount,
              status: "PENDING_PAYMENT",
              lockExpiresAt,
            },
          });
        });
      } catch (err) {
        if (isOverlapViolation(err)) {
          throw Errors.conflict("VEHICLE_UNAVAILABLE", "This vehicle was just booked by someone else for those dates");
        }
        if (isUniqueViolation(err, "booking_code")) continue; // extremely rare code collision → new code
        throw err;
      }
    }
    throw Errors.conflict("BOOKING_CODE_COLLISION", "Could not create the booking, please retry");
  });

  await safely("hold set", () => deps.kv.set(holdKey(booking.id), "1", deps.config.holdMinutes * 60), undefined);

  return { booking: await getBookingView(deps.db, booking.id, user), quote };
}

// ───────────────────────── reading ─────────────────────────

type BookingRow = Booking & { vehicle: Pick<Vehicle, "id" | "brand" | "model" | "year" | "plateNumber" | "category" | "imagesJson">; payments: Payment[] };

const isoOrNull = (d: Date | null) => (d ? d.toISOString() : null);

export function toBookingView(b: BookingRow, viewer: Pick<AuthUser, "role">) {
  const staff = viewer.role === "ADMIN" || viewer.role === "OWNER";
  const showPlate = staff || viewer.role === "DRIVER" || ["CONFIRMED", "ONGOING", "COMPLETED"].includes(b.status);
  return {
    id: b.id,
    bookingCode: b.bookingCode,
    status: b.status,
    tripStatus: b.tripStatus,
    serviceType: b.serviceType,
    currency: b.currency,
    timezone: b.timezone,
    startTime: b.startTime.toISOString(),
    endTime: b.endTime.toISOString(),
    effectiveEndTime: b.effectiveEndTime.toISOString(),
    lockExpiresAt: isoOrNull(b.lockExpiresAt),
    amounts: {
      base: b.baseAmount.toString(),
      extraFees: b.extraFees.toString(),
      overtime: b.overtimeFee.toString(),
      total: b.totalAmount.toString(),
      deposit: b.depositAmount.toString(),
    },
    vehicle: {
      id: b.vehicle.id,
      brand: b.vehicle.brand,
      model: b.vehicle.model,
      year: b.vehicle.year,
      category: b.vehicle.category,
      images: b.vehicle.imagesJson,
      ...(showPlate ? { plateNumber: b.vehicle.plateNumber } : {}),
    },
    payments: b.payments.map((p) => ({
      id: p.id,
      type: p.type,
      method: p.method,
      status: p.status,
      amount: p.amount.toString(),
      paidAt: isoOrNull(p.paidAt),
      // Staff need these to verify transfers; customers only ever see their own proof via a signed URL.
      ...(staff ? { hasProof: Boolean(p.proofObjectKey), gatewayRef: p.gatewayRef } : {}),
    })),
    createdAt: b.createdAt.toISOString(),
  };
}

/** Load a booking visible to `viewer`; 404 if it isn't theirs (never reveal other people's bookings). */
export async function getBookingView(db: Db, bookingId: string, viewer: AuthUser) {
  const b = await db.booking.findUnique({
    where: { id: bookingId },
    include: {
      vehicle: { select: { id: true, brand: true, model: true, year: true, plateNumber: true, category: true, imagesJson: true } },
      payments: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!b) throw Errors.notFound("Booking not found");
  const allowed =
    viewer.role === "ADMIN" ||
    viewer.role === "OWNER" ||
    (viewer.role === "CUSTOMER" && b.customerId === viewer.id) ||
    (viewer.role === "DRIVER" && b.driverId === viewer.id);
  if (!allowed) throw Errors.notFound("Booking not found");
  return toBookingView(b, viewer);
}

export async function listMyBookings(db: Db, viewer: AuthUser, take = 50) {
  const rows = await db.booking.findMany({
    where: viewer.role === "CUSTOMER" ? { customerId: viewer.id } : viewer.role === "DRIVER" ? { driverId: viewer.id } : {},
    orderBy: { createdAt: "desc" },
    take,
    include: {
      vehicle: { select: { id: true, brand: true, model: true, year: true, plateNumber: true, category: true, imagesJson: true } },
      payments: { orderBy: { createdAt: "asc" } },
    },
  });
  return rows.map((b) => toBookingView(b, viewer));
}
