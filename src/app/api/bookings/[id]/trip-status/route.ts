import { z } from "zod";
import { authed } from "@/server/api";
import { Errors, handle, ok, readJson } from "@/server/http";
import { tripStatusInput, updateTripStatus } from "@/server/services/staff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/bookings/:id/trip-status — driver progress: EN_ROUTE → PICKED_UP → COMPLETED (in order). */
export const POST = handle<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw Errors.notFound("Booking not found");
  const { c, user, ip } = await authed(req, ["ADMIN", "OWNER", "DRIVER"]);
  const { to } = await readJson(req, tripStatusInput);
  return ok(await updateTripStatus(c.db, user, id, to, ip));
});
