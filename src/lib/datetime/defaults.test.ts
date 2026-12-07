import { describe, expect, it } from "vitest";
import { defaultRentalRange, minPickupInput } from "./defaults";

describe("search form defaults", () => {
  it("defaults to tomorrow 09:00 (Dili) for two days", () => {
    // 10:00 Dili on Mon 7 Dec 2026
    expect(defaultRentalRange(new Date("2026-12-07T01:00:00Z"))).toEqual({ start: "2026-12-08T09:00", end: "2026-12-10T09:00" });
  });

  it("uses the Dili date even when UTC is still on the previous day", () => {
    // 23:30 Dili on 7 Dec = 14:30Z; "tomorrow" is the 8th in Dili
    expect(defaultRentalRange(new Date("2026-12-07T14:30:00Z")).start).toBe("2026-12-08T09:00");
    // 00:30 Dili on 8 Dec = 15:30Z on the 7th → tomorrow is the 9th
    expect(defaultRentalRange(new Date("2026-12-07T15:30:00Z")).start).toBe("2026-12-09T09:00");
  });

  it("minimum pick-up is now + lead time rounded up to 5 minutes, in Dili time", () => {
    expect(minPickupInput(new Date("2026-12-07T01:00:00Z"))).toBe("2026-12-07T10:30");
    expect(minPickupInput(new Date("2026-12-07T01:01:00Z"))).toBe("2026-12-07T10:35");
    expect(minPickupInput(new Date("2026-12-07T01:00:00Z"), 60)).toBe("2026-12-07T11:00");
  });
});
