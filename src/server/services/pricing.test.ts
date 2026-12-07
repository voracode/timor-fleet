import { describe, expect, it } from "vitest";
import { parseDiliLocal } from "@/lib/datetime/dili";
import { RENTAL_POLICY, calculateQuote, validateRentalWindow } from "./pricing";

const vehicle = { basePricePerDay: "45.00", overtimePricePerHour: "6.00", depositAmount: "250.00" };
const start = parseDiliLocal("2026-12-10T09:00");

describe("calculateQuote", () => {
  it("itemises a 3-day rental in exact USD", () => {
    const q = calculateQuote(vehicle, start, parseDiliLocal("2026-12-13T09:00"));
    expect(q).toMatchObject({
      currency: "USD",
      days: 3,
      dailyRate: "45.00",
      baseAmount: "135.00",
      extraFees: "0.00",
      depositAmount: "250.00",
      overtimeRatePerHour: "6.00",
      totalAmount: "135.00",
      dueAtPickupOrCheckout: "385.00",
    });
    expect(q.policy).toBe(RENTAL_POLICY);
  });

  it("charges every started 24h block, minimum one day", () => {
    expect(calculateQuote(vehicle, start, parseDiliLocal("2026-12-10T14:00")).days).toBe(1);
    expect(calculateQuote(vehicle, start, parseDiliLocal("2026-12-11T09:01")).days).toBe(2);
  });

  it("keeps the deposit out of the rental total (it is refundable, not revenue)", () => {
    const q = calculateQuote(vehicle, start, parseDiliLocal("2026-12-11T09:00"), "12.50");
    expect(q.totalAmount).toBe("57.50"); // 45.00 + 12.50
    expect(q.dueAtPickupOrCheckout).toBe("307.50"); // + 250.00 deposit
  });

  it("has no floating-point drift", () => {
    const v = { basePricePerDay: "19.99", overtimePricePerHour: "1.10", depositAmount: "0.10" };
    const q = calculateQuote(v, start, parseDiliLocal("2026-12-13T09:00"));
    expect(q.baseAmount).toBe("59.97");
    expect(q.dueAtPickupOrCheckout).toBe("60.07");
  });

  it("rejects negative extra fees", () => {
    expect(() => calculateQuote(vehicle, start, parseDiliLocal("2026-12-11T09:00"), "-1")).toThrow(RangeError);
  });
});

describe("validateRentalWindow", () => {
  const now = parseDiliLocal("2026-12-07T10:00");
  const plus = (h: number, from = start) => new Date(from.getTime() + h * 3_600_000);

  it("accepts a normal rental", () => {
    expect(() => validateRentalWindow(start, plus(48), now)).not.toThrow();
  });

  it.each([
    ["end not after start", start, start, "END_BEFORE_START"],
    ["pick-up in the past", plus(-100, now), plus(-50, now), "START_TOO_SOON"],
    ["pick-up inside the lead time", plus(0.25, now), plus(30, now), "START_TOO_SOON"],
    ["under the minimum duration", start, plus(3), "RENTAL_TOO_SHORT"],
    ["over the maximum duration", start, plus(24 * 61), "RENTAL_TOO_LONG"],
    ["booked too far ahead", plus(24 * 400, now), plus(24 * 402, now), "START_TOO_FAR"],
  ])("rejects %s", (_name, s, e, code) => {
    expect(() => validateRentalWindow(s, e, now)).toThrow(code);
  });

  it("accepts pick-up exactly at the minimum lead time", () => {
    const s = new Date(now.getTime() + RENTAL_POLICY.minLeadMinutes * 60_000);
    expect(() => validateRentalWindow(s, plus(48, s), now)).not.toThrow();
  });
});
