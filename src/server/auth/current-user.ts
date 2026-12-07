import { cache } from "react";
import { cookies } from "next/headers";
import type { Role } from "@/generated/prisma/client";
import { getContainer } from "../container";
import { SESSION_COOKIE, authenticateToken, type AuthUser } from "./session";

/** The signed-in user for the current server-rendered request (deduplicated per request), or null. */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const c = getContainer();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return authenticateToken(token, { db: c.db, authSecret: c.config.authSecret });
});

export const STAFF_ROLES: readonly Role[] = ["ADMIN", "OWNER"];
export const isStaffRole = (role: Role) => role === "ADMIN" || role === "OWNER";
