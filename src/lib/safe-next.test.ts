import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

describe("safeNext", () => {
  it("keeps same-site paths, including query strings", () => {
    expect(safeNext("/checkout?vehicle=abc&start=2026-12-10T09:00")).toBe("/checkout?vehicle=abc&start=2026-12-10T09:00");
    expect(safeNext("/account")).toBe("/account");
  });

  it("falls back when nothing is given", () => {
    expect(safeNext(undefined)).toBe("/account");
    expect(safeNext("", "/admin")).toBe("/admin");
  });

  it("refuses anything that could leave the site", () => {
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "evil.example/path", "javascript:alert(1)"]) {
      expect(safeNext(bad, "/account"), bad).toBe("/account");
    }
  });
});
