import { timingSafeEqual } from "node:crypto";
import { getContainer } from "@/server/container";
import { ApiError, handle, ok } from "@/server/http";
import { expireStaleHolds } from "@/server/services/holds";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(req: Request, secret: string | undefined): boolean {
  if (!secret) return false;
  const given = Buffer.from((req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, ""));
  const want = Buffer.from(secret);
  return given.length === want.length && timingSafeEqual(given, want);
}

/**
 * POST /api/internal/cron/expire-holds — expire abandoned checkouts (PENDING_PAYMENT past their 15-minute hold).
 * Call every minute from a scheduler (cron, Vercel Cron, a worker) with `Authorization: Bearer $CRON_SECRET`.
 * Safe to run concurrently and repeatedly. Correctness doesn't depend on it: createBooking also expires
 * stale holds lazily for the vehicle being booked.
 */
export const POST = handle(async (req) => {
  const c = getContainer();
  if (!authorized(req, c.config.cronSecret)) throw new ApiError(401, "UNAUTHORIZED", "Invalid cron credentials");
  const expired = await expireStaleHolds({ db: c.db, kv: c.kv });
  return ok({ expired: expired.length });
});
