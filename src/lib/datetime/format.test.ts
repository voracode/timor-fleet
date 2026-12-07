import { describe, expect, it } from "vitest";
import { formatDateTime } from "./format";

const d = new Date("2026-12-10T00:00:00Z"); // Thursday 10 Dec 2026, 09:00 in Dili
const lateUtc = new Date("2026-12-09T16:30:00Z"); // still 9 Dec in UTC, but 01:30 on 10 Dec in Dili

describe("formatDateTime (Asia/Dili, 24h)", () => {
  it("English", () => {
    expect(formatDateTime(d, "en", "time")).toBe("09:00");
    expect(formatDateTime(d, "en", "date")).toBe("Dec 10, 2026");
    expect(formatDateTime(d, "en", "long")).toBe("Thursday, December 10, 2026");
  });

  it("Portuguese", () => {
    expect(formatDateTime(d, "pt", "time")).toBe("09:00");
    expect(formatDateTime(d, "pt", "long")).toContain("10 de dezembro de 2026");
  });

  it("Indonesian", () => {
    expect(formatDateTime(d, "id", "time")).toBe("09.00");
    expect(formatDateTime(d, "id", "long")).toContain("10 Desember 2026");
  });

  it("Tetun uses Tetun month and weekday names (ICU has no `tet` data)", () => {
    expect(formatDateTime(d, "tet", "time")).toBe("09:00");
    expect(formatDateTime(d, "tet", "date")).toBe("10 Dez 2026");
    expect(formatDateTime(d, "tet", "dateTime")).toBe("10 Dez 2026, 09:00");
    expect(formatDateTime(d, "tet", "long")).toBe("Kinta, 10 Dezembru 2026");
    expect(formatDateTime(d, "tet", "longDateTime")).toBe("Kinta, 10 Dezembru 2026, 09:00");
  });

  it("uses the Dili date, not the UTC date, in every language", () => {
    expect(formatDateTime(lateUtc, "tet", "dateTime")).toBe("10 Dez 2026, 01:30");
    expect(formatDateTime(lateUtc, "en", "dateTime")).toContain("Dec 10, 2026");
  });

  it("rejects invalid dates", () => {
    expect(() => formatDateTime("nope", "en")).toThrow(RangeError);
  });
});
