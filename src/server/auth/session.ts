/**
 * Cookie sessions: a signed JWT (HS256) in an HttpOnly, SameSite=Lax cookie. The user row is re-read on
 * every authenticated request so deactivating an account or changing a role takes effect immediately.
 */
import { jwtVerify, SignJWT } from "jose";
import type { Locale as DbLocale, Role } from "@/generated/prisma/client";
import { ApiError, Errors } from "../http";
import type { Actor } from "../actor";
import type { Db } from "../db";

export const SESSION_COOKIE = "tf_session";
export const SESSION_TTL_SEC = 12 * 60 * 60;

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  preferredLocale: DbLocale;
};

const key = (secret: string) => new TextEncoder().encode(secret);

export async function signSession(sub: string, secret: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_TTL_SEC}s`)
    .sign(key(secret));
}

/** Returns the user id (subject) or null if the token is missing, forged or expired. */
export async function verifySession(token: string | undefined, secret: string): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(secret), { algorithms: ["HS256"] });
    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0 && part.slice(0, idx).trim() === name) return decodeURIComponent(part.slice(idx + 1).trim());
  }
  return undefined;
}

export function sessionCookie(token: string, secure: boolean): string {
  return [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_TTL_SEC}`,
    secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function clearedSessionCookie(secure: boolean): string {
  return [`${SESSION_COOKIE}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0", secure ? "Secure" : ""]
    .filter(Boolean)
    .join("; ");
}

/** Resolve the signed-in, active user for a request, or null. */
export async function authenticate(req: Request, deps: { db: Db; authSecret: string }): Promise<AuthUser | null> {
  return authenticateToken(readCookie(req, SESSION_COOKIE), deps);
}

/** Same as `authenticate` but from a raw cookie value (used by server components via next/headers). */
export async function authenticateToken(token: string | undefined, deps: { db: Db; authSecret: string }): Promise<AuthUser | null> {
  const userId = await verifySession(token, deps.authSecret);
  if (!userId) return null;
  const user = await deps.db.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, role: true, preferredLocale: true, isActive: true },
  });
  if (!user || !user.isActive) return null;
  const { isActive: _ignored, ...rest } = user;
  return rest;
}

export async function requireUser(
  req: Request,
  deps: { db: Db; authSecret: string },
  roles?: readonly Role[],
): Promise<AuthUser> {
  const user = await authenticate(req, deps);
  if (!user) throw Errors.unauthorized();
  if (roles && !roles.includes(user.role)) throw new ApiError(403, "FORBIDDEN", "You do not have permission to do this");
  return user;
}

export const toActor = (u: AuthUser): Actor => ({ kind: "user", id: u.id, role: u.role });
