import type { Role } from "@/generated/prisma/client";
import { requireUser } from "./auth/session";
import { getContainer } from "./container";
import { assertSameOrigin, clientIp } from "./http";

/**
 * Standard preamble for authenticated route handlers: CSRF origin check (state-changing methods),
 * session → active user, optional role gate. Returns the container, the user and the client IP.
 */
export async function authed(req: Request, roles?: readonly Role[]) {
  const c = getContainer();
  assertSameOrigin(req, c.config.appUrl);
  const user = await requireUser(req, { db: c.db, authSecret: c.config.authSecret }, roles);
  return { c, user, ip: clientIp(req) };
}

export const NO_STORE = { headers: { "cache-control": "no-store" } } as const;
