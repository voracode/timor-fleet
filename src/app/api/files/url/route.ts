import { z } from "zod";
import { authed } from "@/server/api";
import { needStorage } from "@/server/container";
import { handle, ok, readJson } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";
import { createDownloadUrl } from "@/server/services/uploads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const input = z.object({ key: z.string().min(1).max(255) });

/**
 * POST /api/files/url — short-lived (5 min) signed GET URL for a private file, after an access check.
 * POST rather than GET so object keys don't end up in access logs. Staff access to KYC documents is audited.
 */
export const POST = handle(async (req) => {
  const { c, user, ip } = await authed(req);
  await enforceRateLimit(c.kv, `file-url:${user.id}`, 60, 600);
  const { key } = await readJson(req, input);
  return ok(await createDownloadUrl({ db: c.db, storage: needStorage(c) }, user, key, ip), { headers: { "cache-control": "no-store" } });
});
