import { describe, expect, it } from "vitest";
import { parseInstant } from "./instant";

describe("parseInstant", () => {
  it("honours an explicit UTC or offset", () => {
    expect(parseInstant("2026-12-10T00:00:00Z").toISOString()).toBe("2026-12-10T00:00:00.000Z");
    expect(parseInstant("2026-12-10T09:00:00+09:00").toISOString()).toBe("2026-12-10T00:00:00.000Z");
    expect(parseInstant("2026-12-09T19:00:00-05:00").toISOString()).toBe("2026-12-10T00:00:00.000Z");
  });

  it("reads offset-less values as Asia/Dili wall-clock time", () => {
    expect(parseInstant("2026-12-10T09:00").toISOString()).toBe("2026-12-10T00:00:00.000Z");
    expect(parseInstant("2026-12-10T09:00:30").toISOString()).toBe("2026-12-10T00:00:30.000Z");
    expect(parseInstant("2026-12-10").toISOString()).toBe("2026-12-09T15:00:00.000Z");
  });

  it("rejects garbage", () => {
    for (const bad of ["", "tomorrow", "10/12/2026", "2026-13-01T00:00:00Z", "2026-12-10T25:00"]) {
      expect(() => parseInstant(bad), bad).toThrow(RangeError);
    }
  });
});
