import { NextResponse } from "next/server";
import { getContainer } from "@/server/container";
import { assertSameOrigin, clientIp, handle, readJson } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";
import { SESSION_TTL_SEC, sessionCookie, signSession } from "@/server/auth/session";
import { registerCustomer, registerInput } from "@/server/services/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/auth/register — create a CUSTOMER account and sign in. */
export const POST = handle(async (req) => {
  const c = getContainer();
  assertSameOrigin(req, c.config.appUrl);
  await enforceRateLimit(c.kv, `register:${clientIp(req) ?? "anon"}`, 10, 3600);
  const body = await readJson(req, registerInput);
  const user = await registerCustomer(c.db, body);
  const token = await signSession(user.id, c.config.authSecret);
  const res = NextResponse.json({ data: { user, expiresInSec: SESSION_TTL_SEC } }, { status: 201 });
  res.headers.append("set-cookie", sessionCookie(token, c.config.isProduction));
  return res;
});
