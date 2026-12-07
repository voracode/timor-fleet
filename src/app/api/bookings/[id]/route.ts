import { z } from "zod";
import { authed } from "@/server/api";
import { Errors, handle, ok } from "@/server/http";
import { getBookingView } from "@/server/services/booking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/bookings/:id — a booking, if it is yours (or you are staff / its assigned driver). */
export const GET = handle<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw Errors.notFound("Booking not found");
  const { c, user } = await authed(req);
  return ok(await getBookingView(c.db, id, user), { headers: { "cache-control": "no-store" } });
});
