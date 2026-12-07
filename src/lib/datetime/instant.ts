import { parseDiliLocal } from "./dili";

/**
 * Parse an API date-time into a UTC instant.
 *  - With an explicit offset/Z ("2026-12-10T00:00:00Z", "…+09:00") it is used as given.
 *  - Without one ("2026-12-10T09:00") it is interpreted as Asia/Dili wall-clock time — the only
 *    timezone Timor Fleet operates in, and what <input type="datetime-local"> produces.
 */
export function parseInstant(value: string): Date {
  const v = value.trim();
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(v) && v.includes("T")) {
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) throw new RangeError(`Invalid date-time: ${value}`);
    return d;
  }
  return parseDiliLocal(v);
}
