/**
 * HTTP plumbing for App Router route handlers: typed errors, JSON helpers, a safe `handle()` wrapper.
 * Errors never leak internals: unknown failures become a generic 500 with a request id for log lookup.
 */
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const Errors = {
  badRequest: (message = "Bad request", details?: unknown) => new ApiError(400, "BAD_REQUEST", message, details),
  unauthorized: (message = "Authentication required") => new ApiError(401, "UNAUTHORIZED", message),
  forbidden: (message = "You do not have permission to do this") => new ApiError(403, "FORBIDDEN", message),
  notFound: (message = "Not found") => new ApiError(404, "NOT_FOUND", message),
  conflict: (code: string, message: string, details?: unknown) => new ApiError(409, code, message, details),
  unprocessable: (code: string, message: string, details?: unknown) => new ApiError(422, code, message, details),
  tooMany: (retryAfterSec: number) =>
    new ApiError(429, "RATE_LIMITED", "Too many requests, please try again later", { retryAfterSec }),
};

export const ok = <T>(data: T, init?: ResponseInit) => NextResponse.json({ data }, init);
export const created = <T>(data: T) => NextResponse.json({ data }, { status: 201 });

function errorResponse(err: unknown, requestId: string): NextResponse {
  if (err instanceof ApiError) {
    const headers: Record<string, string> = { "x-request-id": requestId };
    if (err.status === 429) headers["retry-after"] = String((err.details as { retryAfterSec?: number })?.retryAfterSec ?? 60);
    return NextResponse.json(
      { error: { code: err.code, message: err.message, details: err.details } },
      { status: err.status, headers },
    );
  }
  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid request",
          details: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
        },
      },
      { status: 422, headers: { "x-request-id": requestId } },
    );
  }
  console.error(`[api ${requestId}]`, err);
  return NextResponse.json(
    { error: { code: "INTERNAL_ERROR", message: "Something went wrong", details: { requestId } } },
    { status: 500, headers: { "x-request-id": requestId } },
  );
}

type RouteContext<P> = { params: Promise<P> };

/** Wrap a route handler so any thrown error becomes a consistent JSON error response. */
export function handle<P = Record<string, string>>(
  fn: (req: Request, ctx: RouteContext<P>) => Promise<Response>,
): (req: Request, ctx: RouteContext<P>) => Promise<Response> {
  return async (req, ctx) => {
    const requestId = randomUUID();
    try {
      return await fn(req, ctx);
    } catch (err) {
      return errorResponse(err, requestId);
    }
  };
}

/** Parse + validate a JSON body. Requires application/json (also a CSRF mitigation for cookie auth). */
export async function readJson<T>(req: Request, schema: ZodType<T>): Promise<T> {
  const type = req.headers.get("content-type") ?? "";
  if (!type.toLowerCase().includes("application/json")) {
    throw new ApiError(415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type must be application/json");
  }
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw Errors.badRequest("Body is not valid JSON");
  }
  return schema.parse(raw);
}

export function parseQuery<T>(req: Request, schema: ZodType<T>): T {
  const url = new URL(req.url);
  return schema.parse(Object.fromEntries(url.searchParams.entries()));
}

/**
 * CSRF guard for cookie-authenticated, state-changing requests: the Origin (or Referer) must be our
 * own site. Browsers always send Origin on cross-site POSTs. Non-browser clients without Origin are
 * allowed only if they are not flagged as cross-site by Fetch Metadata.
 */
export function assertSameOrigin(req: Request, appUrl: string): void {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return;
  const expected = new URL(appUrl).origin;
  const origin = req.headers.get("origin");
  if (origin) {
    if (origin !== expected) throw Errors.forbidden("Cross-origin request blocked");
    return;
  }
  if (req.headers.get("sec-fetch-site") === "cross-site") throw Errors.forbidden("Cross-origin request blocked");
}

export function clientIp(req: Request): string | null {
  const fwd = req.headers.get("x-forwarded-for");
  const ip = (fwd?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "").trim();
  return ip ? ip.slice(0, 45) : null;
}
