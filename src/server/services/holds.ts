import { systemActor } from "../actor";
import { writeAudit } from "../audit";
import type { Db } from "../db";
import { safely, type KeyValueStore } from "../kv";

export const holdKey = (bookingId: string) => `hold:${bookingId}`;
export const vehicleLockKey = (vehicleId: string) => `lock:vehicle:${vehicleId}`;

/**
 * Expire checkout holds that ran out (PENDING_PAYMENT past lock_expires_at → EXPIRED).
 * Setting status = EXPIRED is what frees the slot: EXPIRED is not in the exclusion constraint's WHERE.
 *
 * The DATABASE is the source of truth for expiry (a Redis key can be evicted or lost). This runs
 *  (a) lazily inside createBooking for the vehicle being booked, so a stale hold never blocks a customer, and
 *  (b) from the cron endpoint for everything else, so abandoned carts are cleaned up and audited.
 * Idempotent and safe to run concurrently: each row is claimed by a status-conditional UPDATE.
 */
export async function expireStaleHolds(
  deps: { db: Db; kv?: KeyValueStore },
  opts: { vehicleId?: string; now?: Date } = {},
): Promise<string[]> {
  const now = opts.now ?? new Date();
  const expired = await deps.db.$transaction(async (tx) => {
    const stale = await tx.booking.findMany({
      where: {
        status: "PENDING_PAYMENT",
        lockExpiresAt: { lte: now },
        ...(opts.vehicleId ? { vehicleId: opts.vehicleId } : {}),
      },
      select: { id: true, bookingCode: true },
    });
    const done: string[] = [];
    for (const b of stale) {
      // Compare-and-set: only the worker that flips the status writes the audit row.
      const res = await tx.booking.updateMany({
        where: { id: b.id, status: "PENDING_PAYMENT", lockExpiresAt: { lte: now } },
        data: { status: "EXPIRED", lockExpiresAt: null },
      });
      if (res.count === 1) {
        // A payment attempt that never completed can no longer be completed.
        await tx.payment.updateMany({
          where: { bookingId: b.id, status: "PENDING" },
          data: { status: "FAILED" },
        });
        await writeAudit(tx, {
          actor: systemActor("hold-expiry"),
          action: "BOOKING_STATUS_CHANGED",
          entityType: "booking",
          entityId: b.id,
          oldValues: { status: "PENDING_PAYMENT" },
          newValues: { status: "EXPIRED", reason: "checkout hold expired" },
        });
        done.push(b.id);
      }
    }
    return done;
  });

  const kv = deps.kv;
  if (kv) {
    for (const id of expired) await safely("hold cleanup", () => kv.del(holdKey(id)), undefined);
  }
  return expired;
}
