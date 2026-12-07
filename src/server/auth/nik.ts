import { createHmac } from "node:crypto";

/**
 * customer_profiles.nik_hash — HMAC-SHA256 of the normalised national ID / passport number, keyed with a
 * server-side pepper. The raw number is never stored. Normalisation (strip spaces/dashes, uppercase) means
 * "1234-5678 9012" and "123456789012" hash identically, which is what the blacklist match relies on.
 */
export function normalizeIdNumber(raw: string): string {
  return raw.replace(/[^0-9A-Za-z]/g, "").toUpperCase();
}

export function hashIdNumber(raw: string, pepper: string): string {
  const normalized = normalizeIdNumber(raw);
  if (normalized.length < 5) throw new RangeError("ID number is too short");
  return createHmac("sha256", pepper).update(normalized).digest("hex");
}

/** Normalise a phone number to digits with a leading + (E.164-ish) for blacklist comparison. */
export function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^0-9+]/g, "");
  return digits.startsWith("+") ? "+" + digits.slice(1).replace(/\+/g, "") : digits.replace(/\+/g, "");
}
