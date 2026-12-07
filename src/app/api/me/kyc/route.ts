import { authed } from "@/server/api";
import { needStorage } from "@/server/container";
import { handle, ok, readJson } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";
import { kycInput, submitKyc } from "@/server/services/kyc";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/me/kyc — attach the uploaded ID + driver's licence (keys from /api/uploads/presign) and the ID
 * number (stored only as a keyed hash). Resets verification; an admin reviews the documents.
 */
export const POST = handle(async (req) => {
  const { c, user, ip } = await authed(req, ["CUSTOMER"]);
  await enforceRateLimit(c.kv, `kyc:${user.id}`, 10, 3600);
  const body = await readJson(req, kycInput);
  return ok(await submitKyc({ db: c.db, storage: needStorage(c), nikHashPepper: c.config.nikHashPepper }, user, body, ip));
});
