import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

// Next 16 "proxy" (formerly middleware): handles locale prefixes (/, /tet, /pt, /id).
export default createMiddleware(routing);

export const config = {
  // Skip API routes, Next internals and any path with a file extension (images, favicon, …).
  matcher: ["/((?!api|trpc|_next|_vercel|.*\\..*).*)"],
};
