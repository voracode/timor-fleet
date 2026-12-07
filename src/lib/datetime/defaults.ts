import { addHours } from "date-fns";
import { startOfNextDiliDay, toDiliInputValue } from "./dili";

/** Sensible default rental window for search forms: tomorrow 09:00 → 2 days later 09:00, as Dili wall-clock input values. */
export function defaultRentalRange(now: Date = new Date()): { start: string; end: string } {
  const start = addHours(startOfNextDiliDay(now), 9);
  return { start: toDiliInputValue(start), end: toDiliInputValue(addHours(start, 48)) };
}

/** Earliest allowed pick-up for <input min>, as a Dili wall-clock input value (now + lead time, rounded up to 5 min). */
export function minPickupInput(now: Date = new Date(), leadMinutes = 30): string {
  const ms = 5 * 60_000;
  const t = new Date(Math.ceil((now.getTime() + leadMinutes * 60_000) / ms) * ms);
  return toDiliInputValue(t);
}
