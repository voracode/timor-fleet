import { getContainer } from "@/server/container";
import { assertSameOrigin, clientIp, created, handle, readJson } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";
import { contactInput, submitContactMessage } from "@/server/services/contact";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/contact — a visitor sends a message from the public Contact page. No account needed. */
export const POST = handle(async (req) => {
  const c = getContainer();
  assertSameOrigin(req, c.config.appUrl);
  const ip = clientIp(req);
  await enforceRateLimit(c.kv, `contact:${ip ?? "anon"}`, 5, 3600);
  const body = await readJson(req, contactInput);
  await submitContactMessage(c.db, body, ip);
  return created({ received: true });
});
