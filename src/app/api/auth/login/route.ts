import { NextResponse } from "next/server";
import { getContainer } from "@/server/container";
import { assertSameOrigin, clientIp, handle, readJson } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";
import { SESSION_TTL_SEC, sessionCookie, signSession } from "@/server/auth/session";
import { loginInput, verifyLogin } from "@/server/services/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/auth/login — brute-force limited per IP and per email. */
export const POST = handle(async (req) => {
  const c = getContainer();
  assertSameOrigin(req, c.config.appUrl);
  const body = await readJson(req, loginInput);
  await enforceRateLimit(c.kv, `login-ip:${clientIp(req) ?? "anon"}`, 30, 900);
  await enforceRateLimit(c.kv, `login-email:${body.email}`, 8, 900);

  const user = await verifyLogin(c.db, body);
  const token = await signSession(user.id, c.config.authSecret);
  const res = NextResponse.json({ data: { user, expiresInSec: SESSION_TTL_SEC } });
  res.headers.append("set-cookie", sessionCookie(token, c.config.isProduction));
  return res;
});
