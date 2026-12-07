import { NextResponse } from "next/server";
import { getContainer } from "@/server/container";
import { assertSameOrigin, handle } from "@/server/http";
import { clearedSessionCookie } from "@/server/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = handle(async (req) => {
  const c = getContainer();
  assertSameOrigin(req, c.config.appUrl);
  const res = NextResponse.json({ data: { signedOut: true } });
  res.headers.append("set-cookie", clearedSessionCookie(c.config.isProduction));
  return res;
});
