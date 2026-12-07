/**
 * Money helpers — USD only.
 *
 * Rules
 *  - DB columns are NUMERIC(12,2) (Prisma `Decimal`). Never do arithmetic on JS floats.
 *    Convert to integer cents, calculate, convert back with `fromCents()`.
 *  - Display is ALWAYS en-US digits ("$45.00", "$1,250.00"), whatever the UI language,
 *    because Timor-Leste uses USD with dot decimals and the brief asks for "$45.00/day".
 */

export const DEFAULT_CURRENCY = "USD" as const;
export type Currency = typeof DEFAULT_CURRENCY;

/** Integer number of US cents. */
export type Cents = number;

/** Anything that stringifies to a decimal: string, number, Prisma.Decimal, decimal.js. */
export type MoneyInput = string | number | { toString(): string };

const DECIMAL_RE = /^([+-])?(\d+)(?:\.(\d+))?$/;

/**
 * Parse a decimal into integer cents. Extra precision is rounded half-up (away from zero).
 * Throws on anything that is not a plain decimal (NaN, "1e3", "$5", "").
 */
export function toCents(value: MoneyInput): Cents {
  const raw = typeof value === "number" ? numberToPlainString(value) : String(value).trim();
  const match = DECIMAL_RE.exec(raw);
  if (!match) throw new RangeError(`Invalid money value: ${JSON.stringify(raw)}`);

  const [, sign, whole = "0", frac = ""] = match;
  const cents = Number(whole) * 100 + Number((frac + "00").slice(0, 2));
  const roundUp = frac.length > 2 && Number(frac[2]) >= 5 ? 1 : 0;
  const total = cents + roundUp;

  if (!Number.isSafeInteger(total)) throw new RangeError(`Money value out of range: ${raw}`);
  return sign === "-" ? -total : total;
}

/** Integer cents → "45.00" (the form Prisma Decimal / Postgres NUMERIC accept). */
export function fromCents(cents: Cents): string {
  if (!Number.isSafeInteger(cents)) throw new RangeError(`Not integer cents: ${cents}`);
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

/** Normalise any money input to the canonical 2-decimal string. */
export function normalizeMoney(value: MoneyInput): string {
  return fromCents(toCents(value));
}

export function sumCents(values: readonly Cents[]): Cents {
  return values.reduce((acc, v) => acc + v, 0);
}

/** cents × quantity, rounded half-up to whole cents (quantity may be fractional, e.g. 1.5 hours). */
export function multiplyCents(cents: Cents, quantity: number): Cents {
  if (!Number.isFinite(quantity)) throw new RangeError(`Invalid quantity: ${quantity}`);
  const product = cents * quantity;
  return product < 0 ? -Math.round(-product) : Math.round(product);
}

const usdFormatter = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: DEFAULT_CURRENCY,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** `formatUSD("45")` → "$45.00" · `formatUSD(-1250.5)` → "-$1,250.50" */
export function formatUSD(value: MoneyInput): string {
  return usdFormatter.format(toCents(value) / 100);
}

/**
 * Price with a unit, e.g. `formatUSDRate(45, t("units.perDay"))` → "$45.00/day".
 * The unit label comes from the message files so it is translated.
 */
export function formatUSDRate(value: MoneyInput, unit: string): string {
  return `${formatUSD(value)}/${unit}`;
}

// Number → decimal string without exponent notation (1e-7 → "0.0000001").
function numberToPlainString(n: number): string {
  if (!Number.isFinite(n)) throw new RangeError(`Invalid money value: ${n}`);
  const s = String(n);
  if (!/e/i.test(s)) return s;
  return n.toFixed(20).replace(/\.?0+$/, "");
}
