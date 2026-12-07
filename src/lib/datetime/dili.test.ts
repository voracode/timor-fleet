import { describe, expect, it } from "vitest";
import {
  addDiliDays,
  computeEffectiveEnd,
  dateOnlyFromKey,
  daysUntilDateOnly,
  diliDateKey,
  diliParts,
  formatDili,
  nextDiliOccurrence,
  overtimeHours,
  parseDiliLocal,
  rangesOverlap,
  rentalDays,
  startOfDiliDay,
  startOfNextDiliDay,
  toDiliInputValue,
} from "./dili";

// Dili = UTC+9. Tests run with TZ=UTC (vitest.config.ts) to prove nothing depends on the machine zone.
describe("parse / format", () => {
  it("parses Dili wall-clock into the right UTC instant", () => {
    expect(parseDiliLocal("2026-12-10T09:00").toISOString()).toBe("2026-12-10T00:00:00.000Z");
    expect(parseDiliLocal("2026-12-10T00:30").toISOString()).toBe("2026-12-09T15:30:00.000Z");
    expect(parseDiliLocal("2026-12-10").toISOString()).toBe("2026-12-09T15:00:00.000Z");
  });

  it("rejects malformed input", () => {
    expect(() => parseDiliLocal("10/12/2026")).toThrow(RangeError);
    expect(() => parseDiliLocal("2026-13-45T25:99")).toThrow(RangeError);
  });

  it("formats in Dili, round-trips with datetime-local values", () => {
    const d = new Date("2026-12-10T00:00:00Z");
    expect(formatDili(d, "yyyy-MM-dd HH:mm")).toBe("2026-12-10 09:00");
    expect(toDiliInputValue(d)).toBe("2026-12-10T09:00");
    expect(parseDiliLocal(toDiliInputValue(d)).getTime()).toBe(d.getTime());
  });

  it("exposes wall-clock parts", () => {
    expect(diliParts(new Date("2026-12-10T00:00:00Z"))).toMatchObject({
      year: 2026, month: 12, day: 10, hour: 9, minute: 0, weekday: 4, // Thursday
    });
  });
});

describe("day boundaries", () => {
  it("late-evening UTC is already the next Dili day", () => {
    const d = new Date("2026-12-09T16:30:00Z"); // 01:30 on 10 Dec in Dili
    expect(diliDateKey(d)).toBe("2026-12-10");
    expect(startOfDiliDay(d).toISOString()).toBe("2026-12-09T15:00:00.000Z");
    expect(startOfNextDiliDay(d).toISOString()).toBe("2026-12-10T15:00:00.000Z");
  });

  it("adds calendar days", () => {
    expect(addDiliDays(new Date("2026-12-10T00:00:00Z"), 3).toISOString()).toBe("2026-12-13T00:00:00.000Z");
    expect(addDiliDays(new Date("2026-12-31T00:00:00Z"), 1).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
});

describe("buffer & overlap (mirrors the DB exclusion constraint)", () => {
  const end = new Date("2026-12-12T00:00:00Z");

  it("adds buffer hours", () => {
    expect(computeEffectiveEnd(end, 2).toISOString()).toBe("2026-12-12T02:00:00.000Z");
    expect(computeEffectiveEnd(end, 2.5).toISOString()).toBe("2026-12-12T02:30:00.000Z");
    expect(computeEffectiveEnd(end, 0).getTime()).toBe(end.getTime());
    expect(() => computeEffectiveEnd(end, -1)).toThrow(RangeError);
  });

  it("treats ranges as half-open", () => {
    const s1 = new Date("2026-12-10T00:00:00Z");
    const e1 = new Date("2026-12-12T02:00:00Z");
    expect(rangesOverlap(s1, e1, new Date("2026-12-11T00:00:00Z"), new Date("2026-12-13T00:00:00Z"))).toBe(true);
    expect(rangesOverlap(s1, e1, new Date("2026-12-12T01:00:00Z"), new Date("2026-12-13T00:00:00Z"))).toBe(true);
    expect(rangesOverlap(s1, e1, new Date("2026-12-12T02:00:00Z"), new Date("2026-12-13T00:00:00Z"))).toBe(false); // back-to-back
    expect(rangesOverlap(s1, e1, new Date("2026-12-01T00:00:00Z"), s1)).toBe(false);
  });
});

describe("rental days & overtime", () => {
  const start = new Date("2026-12-10T00:00:00Z");

  it("counts every started 24h block, minimum 1", () => {
    expect(rentalDays(start, new Date("2026-12-10T05:00:00Z"))).toBe(1);
    expect(rentalDays(start, new Date("2026-12-11T00:00:00Z"))).toBe(1);
    expect(rentalDays(start, new Date("2026-12-11T00:01:00Z"))).toBe(2);
    expect(rentalDays(start, new Date("2026-12-12T00:00:00Z"))).toBe(2);
    expect(() => rentalDays(start, start)).toThrow(RangeError);
  });

  it("rounds overtime up to whole hours after grace", () => {
    const sched = new Date("2026-12-12T00:00:00Z");
    expect(overtimeHours(sched, new Date("2026-12-11T23:00:00Z"))).toBe(0); // early
    expect(overtimeHours(sched, sched)).toBe(0);
    expect(overtimeHours(sched, new Date("2026-12-12T00:01:00Z"))).toBe(1);
    expect(overtimeHours(sched, new Date("2026-12-12T01:00:00Z"))).toBe(1);
    expect(overtimeHours(sched, new Date("2026-12-12T01:01:00Z"))).toBe(2);
    expect(overtimeHours(sched, new Date("2026-12-12T00:20:00Z"), 30)).toBe(0);
    expect(overtimeHours(sched, new Date("2026-12-12T00:31:00Z"), 30)).toBe(1);
  });
});

describe("nextDiliOccurrence (cron)", () => {
  it("returns later today when the time has not passed", () => {
    // 10:00 Dili; daily recap at 20:00 Dili
    const from = new Date("2026-12-10T01:00:00Z");
    expect(nextDiliOccurrence(20, 0, from).toISOString()).toBe("2026-12-10T11:00:00.000Z");
  });

  it("rolls to tomorrow when it already passed, and is strictly after `from`", () => {
    const at2000 = new Date("2026-12-10T11:00:00Z");
    expect(nextDiliOccurrence(20, 0, at2000).toISOString()).toBe("2026-12-11T11:00:00.000Z");
    expect(nextDiliOccurrence(20, 0, new Date("2026-12-10T12:00:00Z")).toISOString()).toBe("2026-12-11T11:00:00.000Z");
  });

  it("uses the Dili date even when UTC is still on the previous day", () => {
    const from = new Date("2026-12-09T16:00:00Z"); // 01:00 on 10 Dec in Dili
    expect(nextDiliOccurrence(8, 0, from).toISOString()).toBe("2026-12-09T23:00:00.000Z");
  });

  it("validates input", () => {
    expect(() => nextDiliOccurrence(24)).toThrow(RangeError);
    expect(() => nextDiliOccurrence(8, 60)).toThrow(RangeError);
  });
});

describe("DATE-only columns (expiry reminders)", () => {
  const expiry = dateOnlyFromKey("2026-12-20");

  it("counts calendar days in Dili", () => {
    expect(daysUntilDateOnly(expiry, new Date("2026-12-10T00:00:00Z"))).toBe(10);
    // 16:30Z on the 9th is already the 10th in Dili → still 10 days, not 11
    expect(daysUntilDateOnly(expiry, new Date("2026-12-09T16:30:00Z"))).toBe(10);
    expect(daysUntilDateOnly(expiry, new Date("2026-12-20T05:00:00Z"))).toBe(0);
    expect(daysUntilDateOnly(expiry, new Date("2026-12-22T05:00:00Z"))).toBe(-2);
  });

  it("builds Prisma-compatible DATE values", () => {
    expect(dateOnlyFromKey("2026-12-20").toISOString()).toBe("2026-12-20T00:00:00.000Z");
    expect(() => dateOnlyFromKey("20-12-2026")).toThrow(RangeError);
  });
});
