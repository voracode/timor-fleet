/**
 * Transparent price calculator. All maths in integer cents (see lib/money.ts); the server is the only
 * source of truth for prices — the client never sends an amount.
 */
import { rentalDays } from "@/lib/datetime/dili";
import { fromCents, multiplyCents, sumCents, toCents, type MoneyInput } from "@/lib/money";

/** Business rules surfaced on the vehicle page and enforced at booking time. */
export const RENTAL_POLICY = {
  /** Pick-up must be at least this far in the future. */
  minLeadMinutes: 30,
  /** Shortest and longest rental accepted online. */
  minRentalHours: 4,
  maxRentalDays: 60,
  /** Bookings can be made at most this far ahead. */
  maxAdvanceDays: 365,
  /** Free cancellation / reschedule up to this many hours before pick-up. */
  freeCancellationHoursBeforePickup: 24,
  /** Late return is forgiven for this long, after which every started hour is charged at the overtime rate. */
  overtimeGraceMinutes: 30,
} as const;

export type VehiclePricing = {
  basePricePerDay: MoneyInput;
  overtimePricePerHour: MoneyInput;
  depositAmount: MoneyInput;
};

export type Quote = {
  currency: "USD";
  days: number;
  dailyRate: string;
  baseAmount: string;
  /** Out-of-town / delivery fees. Zero until pricing rules for them are configured (staff can set it per booking). */
  extraFees: string;
  /** Refundable security deposit — held, not revenue, NOT included in totalAmount. */
  depositAmount: string;
  overtimeRatePerHour: string;
  /** Rental charge = base + extra fees (+ overtime, added at check-in). */
  totalAmount: string;
  /** What the customer pays in total up front: rental charge + deposit. */
  dueAtPickupOrCheckout: string;
  policy: typeof RENTAL_POLICY;
};

export function calculateQuote(
  vehicle: VehiclePricing,
  start: Date,
  end: Date,
  extraFees: MoneyInput = "0",
): Quote {
  const days = rentalDays(start, end);
  const daily = toCents(vehicle.basePricePerDay);
  const base = multiplyCents(daily, days);
  const extra = toCents(extraFees);
  if (extra < 0) throw new RangeError("Extra fees cannot be negative");
  const deposit = toCents(vehicle.depositAmount);
  const total = sumCents([base, extra]);

  return {
    currency: "USD",
    days,
    dailyRate: fromCents(daily),
    baseAmount: fromCents(base),
    extraFees: fromCents(extra),
    depositAmount: fromCents(deposit),
    overtimeRatePerHour: fromCents(toCents(vehicle.overtimePricePerHour)),
    totalAmount: fromCents(total),
    dueAtPickupOrCheckout: fromCents(total + deposit),
    policy: RENTAL_POLICY,
  };
}

/** Validate a requested rental window against RENTAL_POLICY. Throws RangeError with a stable code in `.message`. */
export function validateRentalWindow(start: Date, end: Date, now: Date = new Date()): void {
  const HOUR = 3_600_000;
  const DAY = 24 * HOUR;
  if (!(end > start)) throw new RangeError("END_BEFORE_START");
  if (start.getTime() < now.getTime() + RENTAL_POLICY.minLeadMinutes * 60_000) throw new RangeError("START_TOO_SOON");
  if (start.getTime() > now.getTime() + RENTAL_POLICY.maxAdvanceDays * DAY) throw new RangeError("START_TOO_FAR");
  if (end.getTime() - start.getTime() < RENTAL_POLICY.minRentalHours * HOUR) throw new RangeError("RENTAL_TOO_SHORT");
  if (end.getTime() - start.getTime() > RENTAL_POLICY.maxRentalDays * DAY) throw new RangeError("RENTAL_TOO_LONG");
}

export const WINDOW_ERROR_MESSAGES: Record<string, string> = {
  END_BEFORE_START: "The end time must be after the start time.",
  START_TOO_SOON: `Pick-up must be at least ${RENTAL_POLICY.minLeadMinutes} minutes from now.`,
  START_TOO_FAR: `Bookings can be made up to ${RENTAL_POLICY.maxAdvanceDays} days ahead.`,
  RENTAL_TOO_SHORT: `The minimum rental is ${RENTAL_POLICY.minRentalHours} hours.`,
  RENTAL_TOO_LONG: `The maximum rental is ${RENTAL_POLICY.maxRentalDays} days.`,
};
