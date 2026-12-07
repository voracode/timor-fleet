import { writeAudit } from "../audit";
import type { DbClient } from "../db";
import { ApiError } from "../http";
import { systemActor } from "../actor";

/**
 * Find a blacklisted customer matching this user's own flag, their ID hash (catches new accounts made by
 * the same person) or their phone number. Returns the matching profile or null.
 */
export async function findBlacklistMatch(db: DbClient, p: { userId: string; nikHash?: string | null; phone?: string | null }) {
  return db.customerProfile.findFirst({
    where: {
      isBlacklisted: true,
      OR: [
        { userId: p.userId },
        ...(p.nikHash ? [{ nikHash: p.nikHash }] : []),
        ...(p.phone ? [{ user: { phone: p.phone } }] : []),
      ],
    },
    select: { userId: true, blacklistReason: true },
  });
}

/**
 * Block a booking/verification by a blacklisted renter. The customer sees a neutral message (no reason, no
 * hint about which identifier matched); admins get an audit entry — the alert hook for notifications.
 */
export async function assertNotBlacklisted(
  db: DbClient,
  p: { userId: string; nikHash?: string | null; phone?: string | null; context: string; ip?: string | null },
) {
  const match = await findBlacklistMatch(db, p);
  if (!match) return;
  await writeAudit(db, {
    actor: systemActor("blacklist-check"),
    action: "BLACKLIST_MATCH",
    entityType: "user",
    entityId: p.userId,
    newValues: { context: p.context, matchedProfile: match.userId, reason: match.blacklistReason ?? null },
    ip: p.ip,
  });
  throw new ApiError(403, "BOOKING_NOT_ALLOWED", "We are unable to process this request. Please contact Timor Fleet support.");
}
