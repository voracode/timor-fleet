/**
 * Where to go after signing in. Only same-site paths are honoured (no open redirect).
 * Lives outside any "use client" module so server pages can call it too.
 */
export function safeNext(next: string | undefined, fallback = "/account"): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : fallback;
}
