import { z } from "zod";
import { authed } from "@/server/api";
import { Errors, handle, ok, readJson } from "@/server/http";
import { verifyPayment, verifyPaymentInput } from "@/server/services/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/payments/:id/verify — admin/owner approves or rejects a bank-transfer receipt. */
export const POST = handle<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw Errors.notFound("Payment not found");
  const { c, user, ip } = await authed(req, ["ADMIN", "OWNER"]);
  const body = await readJson(req, verifyPaymentInput);
  return ok(await verifyPayment({ db: c.db, kv: c.kv }, user, id, body, { ip }));
});
