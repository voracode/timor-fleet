import { z } from "zod";
import { authed } from "@/server/api";
import { needStorage } from "@/server/container";
import { Errors, created, handle, readJson } from "@/server/http";
import { handoverInput, recordHandover } from "@/server/services/handover";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/bookings/:id/handover — check-out / check-in: odometer, fuel, checklist, photos and the customer's
 * e-signature. By default also starts (check-out) or closes (check-in, with overtime) the rental atomically.
 * Staff, or the driver assigned to the booking.
 */
export const POST = handle<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw Errors.notFound("Booking not found");
  const { c, user, ip } = await authed(req, ["ADMIN", "OWNER", "DRIVER"]);
  const body = await readJson(req, handoverInput);
  return created(await recordHandover({ db: c.db, kv: c.kv, storage: needStorage(c) }, user, id, body, { ip }));
});
