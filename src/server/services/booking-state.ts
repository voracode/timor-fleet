/**
 * Strict booking state machine.
 *
 *   PENDING_PAYMENT ──► WAITING_VERIFICATION ──► CONFIRMED ──► ONGOING ──► COMPLETED
 *        │  └────────────────────────────────────► ▲  (paid in full)
 *        ├──► EXPIRED   (checkout hold ran out — system only)
 *        └──► CANCELLED (also from WAITING_VERIFICATION and CONFIRMED)
 *
 * Every transition is: (1) validated against the table, (2) authorised for the actor, (3) checked against
 * business guards, (4) applied with a compare-and-set UPDATE (WHERE status = <from>) so two concurrent
 * requests can never both win, and (5) recorded in the append-only audit log in the same transaction.
 */
import type { Booking, BookingStatus } from "@/generated/prisma/client";
import { diliDateKey } from "@/lib/datetime/dili";
import { toCents } from "@/lib/money";
import { isStaff, type Actor } from "../actor";
import { writeAudit } from "../audit";
import type { Db, DbClient } from "../db";
import { ApiError, Errors } from "../http";
import { safely, type KeyValueStore } from "../kv";
import { holdKey } from "./holds";

export const TRANSITIONS: Record<BookingStatus, readonly BookingStatus[]> = {
  PENDING_PAYMENT: ["WAITING_VERIFICATION", "CONFIRMED", "CANCELLED", "EXPIRED"],
  WAITING_VERIFICATION: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["ONGOING", "CANCELLED"],
  ONGOING: ["COMPLETED"],
  COMPLETED: [],
  CANCELLED: [],
  EXPIRED: [],
};

export const canTransition = (from: BookingStatus, to: BookingStatus): boolean => TRANSITIONS[from].includes(to);
export const isTerminal = (s: BookingStatus): boolean => TRANSITIONS[s].length === 0;

type ActorClass = "SYSTEM" | "ADMIN" | "OWNER" | "CUSTOMER_OWNER" | "DRIVER_ASSIGNED";

const ALLOWED: Record<string, readonly ActorClass[]> = {
  "PENDING_PAYMENT>WAITING_VERIFICATION": ["CUSTOMER_OWNER", "ADMIN", "OWNER", "SYSTEM"],
  "PENDING_PAYMENT>CONFIRMED": ["ADMIN", "OWNER", "SYSTEM"],
  "PENDING_PAYMENT>CANCELLED": ["CUSTOMER_OWNER", "ADMIN", "OWNER"],
  "PENDING_PAYMENT>EXPIRED": ["SYSTEM"],
  "WAITING_VERIFICATION>CONFIRMED": ["ADMIN", "OWNER", "SYSTEM"],
  "WAITING_VERIFICATION>CANCELLED": ["CUSTOMER_OWNER", "ADMIN", "OWNER"],
  "CONFIRMED>ONGOING": ["ADMIN", "OWNER", "DRIVER_ASSIGNED"],
  "CONFIRMED>CANCELLED": ["CUSTOMER_OWNER", "ADMIN", "OWNER"],
  "ONGOING>COMPLETED": ["ADMIN", "OWNER", "DRIVER_ASSIGNED"],
};

function actorClasses(actor: Actor, booking: Pick<Booking, "customerId" | "driverId">): ActorClass[] {
  if (actor.kind === "system") return ["SYSTEM"];
  const out: ActorClass[] = [];
  if (actor.role === "ADMIN") out.push("ADMIN");
  if (actor.role === "OWNER") out.push("OWNER");
  if (actor.role === "CUSTOMER" && actor.id === booking.customerId) out.push("CUSTOMER_OWNER");
  if (actor.role === "DRIVER" && actor.id === booking.driverId) out.push("DRIVER_ASSIGNED");
  return out;
}

export function isActorAllowed(
  actor: Actor,
  booking: Pick<Booking, "customerId" | "driverId">,
  from: BookingStatus,
  to: BookingStatus,
): boolean {
  const allowed = ALLOWED[`${from}>${to}`] ?? [];
  return actorClasses(actor, booking).some((c) => allowed.includes(c));
}

export type TransitionOptions = {
  reason?: string;
  ip?: string | null;
  /**
   * Staff-only escape hatch for the business guards (e.g. confirm on a promised cash payment).
   * Requires a written reason and is recorded as BOOKING_GUARD_OVERRIDDEN. Never skips the transition table.
   */
  override?: { reason: string };
  now?: Date;
};

export type TransitionResult = { booking: Booking; changed: boolean; from: BookingStatus };

/** Run inside a transaction (or any DbClient). Call `releaseHoldAfterCommit` once the transaction commits. */
export async function transitionBookingTx(
  tx: DbClient,
  bookingId: string,
  to: BookingStatus,
  actor: Actor,
  opts: TransitionOptions = {},
): Promise<TransitionResult> {
  const booking = await tx.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw Errors.notFound("Booking not found");
  const from = booking.status;

  if (from === to) return { booking, changed: false, from }; // idempotent (webhook retries, double clicks)

  if (!canTransition(from, to)) {
    throw Errors.conflict("INVALID_TRANSITION", `A ${from} booking cannot become ${to}`, { from, to, allowed: TRANSITIONS[from] });
  }
  if (!isActorAllowed(actor, booking, from, to)) {
    // Don't reveal the existence of other people's bookings.
    if (actor.kind === "user" && !isStaff(actor) && booking.customerId !== actor.id && booking.driverId !== actor.id) {
      throw Errors.notFound("Booking not found");
    }
    throw Errors.forbidden(`You are not allowed to change this booking from ${from} to ${to}`);
  }

  let overridden = false;
  const failure = await checkGuards(tx, booking, to);
  if (failure) {
    if (opts.override && isStaff(actor) && opts.override.reason.trim().length >= 5) {
      overridden = true;
    } else {
      throw Errors.unprocessable(failure.code, failure.message);
    }
  }

  // Compare-and-set: succeeds only if nobody changed the status since we read it.
  const res = await tx.booking.updateMany({
    where: { id: bookingId, status: from },
    data: {
      status: to,
      // The 15-minute hold only means something while PENDING_PAYMENT.
      ...(to !== "PENDING_PAYMENT" ? { lockExpiresAt: null } : {}),
    },
  });
  if (res.count !== 1) throw Errors.conflict("CONCURRENT_MODIFICATION", "The booking was changed by someone else. Please reload.");

  const now = opts.now ?? new Date();
  const hoursBeforePickup = (booking.startTime.getTime() - now.getTime()) / 3_600_000;

  await writeAudit(tx, {
    actor,
    action: to === "CANCELLED" ? "BOOKING_CANCELLED" : "BOOKING_STATUS_CHANGED",
    entityType: "booking",
    entityId: bookingId,
    oldValues: { status: from },
    newValues: {
      status: to,
      ...(opts.reason ? { reason: opts.reason } : {}),
      ...(to === "CANCELLED" ? { hoursBeforePickup: Math.round(hoursBeforePickup * 10) / 10, pickupDay: diliDateKey(booking.startTime) } : {}),
    },
    ip: opts.ip,
  });

  if (overridden && opts.override) {
    await writeAudit(tx, {
      actor,
      action: "BOOKING_GUARD_OVERRIDDEN",
      entityType: "booking",
      entityId: bookingId,
      newValues: { to, guard: failure?.code ?? null, reason: opts.override.reason },
      ip: opts.ip,
    });
  }

  const updated = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
  return { booking: updated, changed: true, from };
}

/** Business guards per target state. Returns a failure or null when the transition may proceed. */
async function checkGuards(
  tx: DbClient,
  booking: Booking,
  to: BookingStatus,
): Promise<{ code: string; message: string } | null> {
  if (to === "CONFIRMED") {
    const paid = await tx.payment.aggregate({
      where: { bookingId: booking.id, status: "PAID", type: "FULL_PAYMENT" },
      _sum: { amount: true },
    });
    const paidCents = toCents(paid._sum.amount?.toString() ?? "0");
    if (paidCents < toCents(booking.totalAmount.toString())) {
      return { code: "PAYMENT_INCOMPLETE", message: "The rental charge has not been paid in full" };
    }
  }

  if (to === "ONGOING") {
    const out = await tx.handover.findFirst({
      where: { bookingId: booking.id, vehicleId: booking.vehicleId, type: "CHECK_OUT" },
      select: { id: true },
    });
    if (!out) return { code: "CHECK_OUT_REQUIRED", message: "Complete the check-out handover before starting the rental" };

    const depositDue = toCents(booking.depositAmount.toString());
    if (depositDue > 0) {
      const dep = await tx.payment.aggregate({
        where: { bookingId: booking.id, status: "PAID", type: "DEPOSIT" },
        _sum: { amount: true },
      });
      if (toCents(dep._sum.amount?.toString() ?? "0") < depositDue) {
        return { code: "DEPOSIT_REQUIRED", message: "The security deposit has not been paid" };
      }
    }

    if (booking.serviceType === "SELF_DRIVE") {
      const profile = await tx.customerProfile.findUnique({
        where: { userId: booking.customerId },
        select: { isVerified: true, isBlacklisted: true },
      });
      if (!profile?.isVerified) return { code: "KYC_NOT_VERIFIED", message: "The renter's ID and driver's licence are not verified yet" };
      if (profile.isBlacklisted) return { code: "CUSTOMER_BLACKLISTED", message: "This customer is blacklisted" };
    }
  }

  if (to === "COMPLETED") {
    const back = await tx.handover.findFirst({
      where: { bookingId: booking.id, vehicleId: booking.vehicleId, type: "CHECK_IN" },
      select: { id: true },
    });
    if (!back) return { code: "CHECK_IN_REQUIRED", message: "Complete the check-in handover before closing the rental" };
  }
  return null;
}

/** Self-contained transition: opens its own transaction, then drops the Redis hold. */
export async function transitionBooking(
  deps: { db: Db; kv?: KeyValueStore },
  bookingId: string,
  to: BookingStatus,
  actor: Actor,
  opts: TransitionOptions = {},
): Promise<TransitionResult> {
  const result = await deps.db.$transaction((tx) => transitionBookingTx(tx, bookingId, to, actor, opts));
  await releaseHoldAfterCommit(deps.kv, bookingId, to);
  return result;
}

export async function releaseHoldAfterCommit(kv: KeyValueStore | undefined, bookingId: string, to: BookingStatus) {
  if (kv && to !== "PENDING_PAYMENT") await safely("hold cleanup", () => kv.del(holdKey(bookingId)), undefined);
}

/**
 * What the public API lets each role ask for directly. Payment-driven moves (→ WAITING_VERIFICATION,
 * → CONFIRMED) and expiry happen through the payment endpoints / webhook / cron, not through here.
 */
export function assertApiTransitionAllowed(actor: Actor, to: BookingStatus): void {
  if (actor.kind !== "user") return;
  if (actor.role === "CUSTOMER" && to !== "CANCELLED") throw Errors.forbidden("Customers can only cancel a booking");
  if (actor.role === "DRIVER" && to !== "ONGOING" && to !== "COMPLETED") throw Errors.forbidden("Drivers can only start or complete a trip");
  if (to === "EXPIRED") throw new ApiError(400, "BAD_REQUEST", "Bookings expire automatically");
}
