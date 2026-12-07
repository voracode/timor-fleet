import type { Role } from "@/generated/prisma/client";
import { redirect } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { getCurrentUser } from "./current-user";
import type { AuthUser } from "./session";

/**
 * Page-level access control for server components. Not signed in → login (and back); wrong role → their own home.
 * (API routes enforce roles again on every call — this only decides what a visitor is shown.)
 */
export async function requireRole(locale: Locale, nextPath: string, allowed: readonly Role[]): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect({ href: { pathname: "/login", query: { next: nextPath } }, locale });
  if (!user) throw new Error("unreachable");
  if (!allowed.includes(user.role)) {
    redirect({ href: user.role === "DRIVER" ? "/driver" : user.role === "CUSTOMER" ? "/account" : "/admin", locale });
  }
  return user;
}

export const requireStaff = (locale: Locale, nextPath: string) => requireRole(locale, nextPath, ["ADMIN", "OWNER"]);
export const requireDriver = (locale: Locale, nextPath: string) => requireRole(locale, nextPath, ["DRIVER", "ADMIN", "OWNER"]);
