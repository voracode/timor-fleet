import { z } from "zod";
import { authed } from "@/server/api";
import { Errors, created, handle, readJson } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";
import { createPayment, createPaymentInput } from "@/server/services/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/bookings/:id/payments — start a payment. The amount is computed server-side.
 * Body: { method: "STRIPE" | "BANK_TRANSFER" | "CASH", type?: "FULL_PAYMENT" | "DEPOSIT" }
 */
export const POST = handle<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw Errors.notFound("Booking not found");
  const { c, user, ip } = await authed(req);
  await enforceRateLimit(c.kv, `payment-create:${user.id}`, 20, 600);
  const body = await readJson(req, createPaymentInput);
  return created(await createPayment({ db: c.db, kv: c.kv, storage: c.storage, stripe: c.stripe }, user, id, body, { ip }));
});
