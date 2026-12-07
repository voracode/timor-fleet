import { z } from "zod";
import { authed } from "@/server/api";
import { needStorage } from "@/server/container";
import { Errors, handle, ok, readJson } from "@/server/http";
import { submitBankProof } from "@/server/services/payments";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const input = z.object({ proofObjectKey: z.string().min(1).max(255) });

/** POST /api/payments/:id/proof — attach the uploaded bank-transfer receipt (key from /api/uploads/presign). */
export const POST = handle<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw Errors.notFound("Payment not found");
  const { c, user, ip } = await authed(req);
  const { proofObjectKey } = await readJson(req, input);
  return ok(await submitBankProof({ db: c.db, kv: c.kv, storage: needStorage(c) }, user, id, proofObjectKey, { ip }));
});
