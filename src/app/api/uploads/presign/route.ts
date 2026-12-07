import { authed } from "@/server/api";
import { needStorage } from "@/server/container";
import { created, handle, readJson } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";
import { createUploadSlot, presignInput } from "@/server/services/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/uploads/presign — get a short-lived URL to PUT one file straight to private storage.
 * Body: { purpose, contentType, size, bookingId? }. The object key is chosen by the server.
 * Client flow: presign → PUT file with the returned headers → send the returned `key` to the endpoint that uses it.
 */
export const POST = handle(async (req) => {
  const { c, user } = await authed(req);
  await enforceRateLimit(c.kv, `presign:${user.id}`, 30, 600);
  const body = await readJson(req, presignInput);
  return created(await createUploadSlot({ db: c.db, storage: needStorage(c) }, user, body));
});
