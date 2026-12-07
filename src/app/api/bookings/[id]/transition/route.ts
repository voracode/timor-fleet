import { z } from "zod";
import { authed } from "@/server/api";
import { toActor } from "@/server/auth/session";
import { Errors, handle, ok, readJson } from "@/server/http";
import { assertApiTransitionAllowed, transitionBooking } from "@/server/services/booking-state";
import { getBookingView } from "@/server/services/booking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const input = z.object({
  to: z.enum(["WAITING_VERIFICATION", "CONFIRMED", "ONGOING", "COMPLETED", "CANCELLED", "EXPIRED"]),
  reason: z.string().trim().max(500).optional(),
  /** Staff only: bypass a business guard (e.g. confirm on promised cash). Needs a written reason; audited. */
  override: z.object({ reason: z.string().trim().min(5).max(500) }).optional(),
});

/**
 * POST /api/bookings/:id/transition — move a booking through the state machine.
 * Customers may only cancel; drivers may only start/complete their own trips; staff may do any valid move.
 * Payment-driven moves normally happen through the payment endpoints/webhook.
 */
export const POST = handle<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw Errors.notFound("Booking not found");
  const { c, user, ip } = await authed(req);
  const body = await readJson(req, input);
  const actor = toActor(user);

  assertApiTransitionAllowed(actor, body.to);
  if (body.override && user.role !== "ADMIN" && user.role !== "OWNER") throw Errors.forbidden("Only staff can override a guard");

  await transitionBooking({ db: c.db, kv: c.kv }, id, body.to, actor, { reason: body.reason, override: body.override, ip });
  return ok(await getBookingView(c.db, id, user));
});
