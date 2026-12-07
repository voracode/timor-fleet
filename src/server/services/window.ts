import { parseInstant } from "@/lib/datetime/instant";
import { Errors } from "../http";
import { WINDOW_ERROR_MESSAGES, validateRentalWindow } from "./pricing";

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
