/**
 * Asia/Dili time utilities.
 *
 * Contract
 *  - Persistence & transport: UTC instants (`Date` / ISO-8601 with `Z`). DB columns are TIMESTAMPTZ.
 *  - Business rules (rental-day boundaries, buffers, overtime, cron schedules, "today"):
 *    computed here, against Asia/Dili (UTC+09:00, no DST since 2000).
 *  - Never use `new Date().getHours()` & friends in business code — they read the server's zone.
 *    Use the helpers below, which name the zone explicitly.
 */
import { addDays, addHours, addMilliseconds } from "date-fns";
import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";

export const DILI_TZ = "Asia/Dili" as const;
/** Fixed offset (Timor-Leste has no DST). Used for sanity checks only; prefer the helpers. */
export const DILI_UTC_OFFSET_MINUTES = 9 * 60;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

// ───────────────────────── parsing & formatting ─────────────────────────

/**
 * Interpret a wall-clock string as Dili time and return the UTC instant.
 * `parseDiliLocal("2026-12-10T09:00")` → 2026-12-10T00:00:00.000Z
 * Use for <input type="datetime-local"> values and admin forms.
 */
export function parseDiliLocal(wallClock: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?)?$/.test(wallClock)) {
    throw new RangeError(`Not a local date-time string: ${JSON.stringify(wallClock)}`);
  }
  const date = fromZonedTime(wallClock, DILI_TZ);
  if (Number.isNaN(date.getTime())) throw new RangeError(`Invalid date-time: ${wallClock}`);
  return date;
}

/** Format an instant in Dili using a date-fns pattern, e.g. `formatDili(d, "yyyy-MM-dd HH:mm")`. */
export function formatDili(date: Date | string | number, pattern: string): string {
  return formatInTimeZone(date, DILI_TZ, pattern);
}

/** Value for <input type="datetime-local"> (Dili wall-clock, minute precision). */
export function toDiliInputValue(date: Date | string | number): string {
  return formatDili(date, "yyyy-MM-dd'T'HH:mm");
}

/** Calendar date key in Dili: "2026-12-10". Use for grouping reports by day. */
export function diliDateKey(date: Date | string | number): string {
  return formatDili(date, "yyyy-MM-dd");
}

/** Dili wall-clock parts of an instant. `weekday`: 0 = Sunday … 6 = Saturday. */
export function diliParts(date: Date | string | number) {
  const z = toZonedTime(date, DILI_TZ); // fields of `z` are the Dili wall clock
  return {
    year: z.getFullYear(),
    month: z.getMonth() + 1,
    day: z.getDate(),
    hour: z.getHours(),
    minute: z.getMinutes(),
    second: z.getSeconds(),
    weekday: z.getDay(),
  };
}

// ───────────────────────── day boundaries ─────────────────────────

/** 00:00:00.000 Dili of the day containing `date`, as a UTC instant. */
export function startOfDiliDay(date: Date | string | number = new Date()): Date {
  return fromZonedTime(`${diliDateKey(date)}T00:00:00.000`, DILI_TZ);
}

/** First instant of the NEXT Dili day (exclusive upper bound — prefer this to "23:59:59"). */
export function startOfNextDiliDay(date: Date | string | number = new Date()): Date {
  return addDiliDays(startOfDiliDay(date), 1);
}

/** Calendar-day arithmetic in Dili (DST-proof even if the zone ever changes). */
export function addDiliDays(date: Date | string | number, days: number): Date {
  const z = toZonedTime(date, DILI_TZ);
  return fromZonedTime(addDays(z, days), DILI_TZ);
}

/** Today's Dili calendar date, "yyyy-MM-dd". */
export function diliToday(now: Date = new Date()): string {
  return diliDateKey(now);
}

// ───────────────────────── rental maths ─────────────────────────

/** end_time + buffer_hours → the value stored in bookings.effective_end_time. */
export function computeEffectiveEnd(endTime: Date, bufferHours: number): Date {
  if (!Number.isFinite(bufferHours) || bufferHours < 0) {
    throw new RangeError(`Invalid buffer hours: ${bufferHours}`);
  }
  return addMilliseconds(endTime, Math.round(bufferHours * HOUR_MS));
}

/**
 * Half-open overlap, identical to the DB constraint `tstzrange(start, end, '[)') && …`.
 * A booking may start exactly when the previous one's effective end is reached.
 */
export function rangesOverlap(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Billable rental days = every started 24h block from pick-up, minimum 1.
 * 09:00 Mon → 09:00 Wed = 2 days; → 10:00 Wed = 3 days (the extra hour is overtime-or-day by policy).
 * Exact day/overtime pricing policy is applied in the pricing service (Phase 3).
 */
export function rentalDays(start: Date, end: Date): number {
  const ms = end.getTime() - start.getTime();
  if (!(ms > 0)) throw new RangeError("Rental end must be after start");
  return Math.max(1, Math.ceil(ms / DAY_MS));
}

/**
 * Whole overtime hours billable for a late return (partial hours round UP).
 * `graceMinutes` is forgiven first: with 30 min grace, 20 min late → 0 h; 31 min late → 1 h.
 */
export function overtimeHours(scheduledEnd: Date, actualReturn: Date, graceMinutes = 0): number {
  const lateMs = actualReturn.getTime() - scheduledEnd.getTime() - graceMinutes * 60_000;
  return lateMs > 0 ? Math.ceil(lateMs / HOUR_MS) : 0;
}

// ───────────────────────── scheduling (cron / reminders) ─────────────────────────

/**
 * Next instant at which the Dili wall clock reads `hour:minute` (strictly after `from`).
 * Drives "daily cash recap at 20:00 Dili", "return reminder", service alerts.
 */
export function nextDiliOccurrence(hour: number, minute = 0, from: Date = new Date()): Date {
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new RangeError(`Invalid hour: ${hour}`);
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) throw new RangeError(`Invalid minute: ${minute}`);
  const hh = String(hour).padStart(2, "0");
  const mm = String(minute).padStart(2, "0");
  const today = fromZonedTime(`${diliDateKey(from)}T${hh}:${mm}:00.000`, DILI_TZ);
  return today > from ? today : addDiliDays(today, 1);
}

/** Return-reminder time: `hoursBefore` hours before a booking's end (e.g. 3 h). */
export function reminderTime(endTime: Date, hoursBefore: number): Date {
  return addHours(endTime, -hoursBefore);
}

// ───────────────────────── DATE-only columns ─────────────────────────

/**
 * Whole calendar days from today (Dili) until a DATE column value (stnk_expiry, insurance_expiry,
 * sim_expiry, scheduled_date). Negative = already expired.
 * Prisma returns DATE columns as a Date at 00:00Z of that calendar date, so read it in UTC.
 */
export function daysUntilDateOnly(dateOnly: Date, now: Date = new Date()): number {
  const target = Date.UTC(dateOnly.getUTCFullYear(), dateOnly.getUTCMonth(), dateOnly.getUTCDate());
  const [y, m, d] = diliToday(now).split("-").map(Number) as [number, number, number];
  const today = Date.UTC(y, m - 1, d);
  return Math.round((target - today) / DAY_MS);
}

/** "2026-12-10" → Date at 00:00Z, the shape Prisma expects for `@db.Date`. */
export function dateOnlyFromKey(key: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new RangeError(`Not a date key: ${key}`);
  const d = new Date(`${key}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) throw new RangeError(`Invalid date key: ${key}`);
  return d;
}
