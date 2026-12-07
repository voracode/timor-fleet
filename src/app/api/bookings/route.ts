import { authed } from "@/server/api";
import { created, handle, ok, readJson } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";
import { createBooking, createBookingInput, listMyBookings } from "@/server/services/booking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/bookings — place a 15-minute hold on a vehicle (PENDING_PAYMENT). Customers only. */
export const POST = handle(async (req) => {
  const { c, user, ip } = await authed(req, ["CUSTOMER"]);
  await enforceRateLimit(c.kv, `booking-create:${user.id}`, 10, 600);
  const input = await readJson(req, createBookingInput);
  const result = await createBooking({ db: c.db, kv: c.kv, config: c.config }, user, input, { ip });
  return created(result);
});

/** GET /api/bookings — my bookings (staff: latest across the fleet). */
export const GET = handle(async (req) => {
  const { c, user } = await authed(req);
  return ok(await listMyBookings(c.db, user), { headers: { "cache-control": "no-store" } });
});
