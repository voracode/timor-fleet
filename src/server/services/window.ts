import { parseInstant } from "@/lib/datetime/instant";
import { Errors } from "../http";
import { WINDOW_ERROR_MESSAGES, validateRentalWindow } from "./pricing";

/**
 * For pages: read an optional window from URL params. Returns `{}` when no dates were given,
 * `{ window }` when valid, or `{ errorCode }` (e.g. START_TOO_SOON) so the page can explain what is wrong.
 */
export function readWindowParams(startRaw?: string, endRaw?: string, now: Date = new Date()): { window?: { start: Date; end: Date }; errorCode?: string } {
  if (!startRaw || !endRaw) return {};
  try {
    return { window: parseRentalWindow(startRaw, endRaw, now) };
  } catch (err) {
    return { errorCode: (err as { code?: string }).code ?? "INVALID_DATE" };
  }
}

/** Parse + validate a requested rental window from API strings. Throws a 422 with a stable error code. */
export function parseRentalWindow(startRaw: string, endRaw: string, now: Date = new Date()): { start: Date; end: Date } {
  try {
    const start = parseInstant(startRaw);
    const end = parseInstant(endRaw);
    validateRentalWindow(start, end, now);
    return { start, end };
  } catch (err) {
    const code = err instanceof RangeError && err.message in WINDOW_ERROR_MESSAGES ? err.message : "INVALID_DATE";
    throw Errors.unprocessable(code, WINDOW_ERROR_MESSAGES[code] ?? "Invalid date or time");
  }
}
