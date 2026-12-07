import { describe, expect, it } from "vitest";
import { formatUSD, formatUSDRate, fromCents, multiplyCents, normalizeMoney, sumCents, toCents } from "./money";

describe("toCents / fromCents", () => {
  it.each([
    ["45", 4500],
    ["45.00", 4500],
    ["45.5", 4550],
    ["0.07", 7],
    ["1250.99", 125099],
    ["-3.20", -320],
    [45, 4500],
    [19.99, 1999],
  ])("toCents(%j) = %i", (input, cents) => {
    expect(toCents(input)).toBe(cents);
  });

  it("avoids binary float errors", () => {
    expect(toCents(1.005)).toBe(101); // 1.005 * 100 === 100.49999… in floats
    expect(toCents(0.1 + 0.2)).toBe(30); // 0.30000000000000004
  });

  it("rounds extra precision half-up", () => {
    expect(toCents("2.344")).toBe(234);
    expect(toCents("2.345")).toBe(235);
    expect(toCents("-2.345")).toBe(-235);
  });

  it("accepts Prisma.Decimal-like objects", () => {
    expect(toCents({ toString: () => "45.00" })).toBe(4500);
  });

  it.each(["", "abc", "1e3", "$5", "1,000.00", " ", "--1"])("rejects %j", (bad) => {
    expect(() => toCents(bad)).toThrow(RangeError);
  });

  it("rejects NaN / Infinity", () => {
    expect(() => toCents(Number.NaN)).toThrow(RangeError);
    expect(() => toCents(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it("fromCents always has two decimals", () => {
    expect(fromCents(4500)).toBe("45.00");
    expect(fromCents(7)).toBe("0.07");
    expect(fromCents(-320)).toBe("-3.20");
    expect(fromCents(0)).toBe("0.00");
  });

  it("normalizeMoney canonicalises", () => {
    expect(normalizeMoney("45")).toBe("45.00");
    expect(normalizeMoney(12.5)).toBe("12.50");
  });
});

describe("arithmetic", () => {
  it("sums and multiplies in cents", () => {
    expect(sumCents([toCents("45.00"), toCents("12.50"), toCents("0.07")])).toBe(5757);
    expect(multiplyCents(toCents("45.00"), 3)).toBe(13500);
    expect(multiplyCents(toCents("5.00"), 1.5)).toBe(750);
    expect(multiplyCents(333, 0.5)).toBe(167); // 166.5 → 167
  });
});

describe("formatUSD", () => {
  it("always shows en-US style USD", () => {
    expect(formatUSD("45")).toBe("$45.00");
    expect(formatUSD(1250.5)).toBe("$1,250.50");
    expect(formatUSD("0")).toBe("$0.00");
    expect(formatUSD("-3.2")).toBe("-$3.20");
  });

  it("formats rates with a translated unit", () => {
    expect(formatUSDRate("45", "day")).toBe("$45.00/day");
    expect(formatUSDRate("45", "loron")).toBe("$45.00/loron");
  });
});
