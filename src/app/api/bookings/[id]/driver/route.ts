import { z } from "zod";
import { authed } from "@/server/api";
import { Errors, handle, ok, readJson } from "@/server/http";
import { assignDriver, assignDriverInput } from "@/server/services/staff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/bookings/:id/driver — assign (or clear, with null) the driver of a with-driver booking. Staff only. */
export const POST = handle<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw Errors.notFound("Booking not found");
  const { c, user, ip } = await authed(req, ["ADMIN", "OWNER"]);
  const { driverId } = await readJson(req, assignDriverInput);
  return ok(await assignDriver(c.db, user, id, driverId, ip));
});
