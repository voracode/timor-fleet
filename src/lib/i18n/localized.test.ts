import { describe, expect, it } from "vitest";
import { buildI18n, localized, renderTemplate } from "./localized";

const desc = { en: "Seven-seat SUV", tet: "SUV ho asentu hitu", pt: "", id: "   " };

describe("localized()", () => {
  it("returns the requested language when present", () => {
    expect(localized(desc, "tet")).toBe("SUV ho asentu hitu");
    expect(localized(desc, "en")).toBe("Seven-seat SUV");
  });

  it("falls back to English for missing, empty or blank text", () => {
    expect(localized(desc, "pt")).toBe("Seven-seat SUV");
    expect(localized(desc, "id")).toBe("Seven-seat SUV");
    expect(localized({ en: "Only English" }, "tet")).toBe("Only English");
  });

  it("is safe on bad data", () => {
    expect(localized(null, "en")).toBe("");
    expect(localized("text", "en")).toBe("");
    expect(localized([], "en")).toBe("");
    expect(localized({ tet: "x" }, "pt")).toBe("");
  });
});

describe("buildI18n()", () => {
  it("drops blanks and requires English", () => {
    expect(buildI18n({ en: " Hi ", tet: "", pt: "Olá" })).toEqual({ en: "Hi", pt: "Olá" });
    expect(() => buildI18n({ pt: "Olá" })).toThrow(/English/);
  });
});

describe("renderTemplate()", () => {
  const tpl = {
    en: "Hi {{name}}, your booking {{code}} starts {{when}}.",
    pt: "Olá {{name}}, a sua reserva {{code}} começa {{when}}.",
  };

  it("fills placeholders in the customer's language", () => {
    const vars = { name: "Maria", code: "TF-2612-ABC123", when: "10 Dez 09:00" };
    expect(renderTemplate(tpl, "pt", vars)).toBe("Olá Maria, a sua reserva TF-2612-ABC123 começa 10 Dez 09:00.");
    expect(renderTemplate(tpl, "tet", vars)).toBe("Hi Maria, your booking TF-2612-ABC123 starts 10 Dez 09:00.");
  });

  it("leaves unknown placeholders visible", () => {
    expect(renderTemplate({ en: "Hi {{name}} {{oops}}" }, "en", { name: "A" })).toBe("Hi A {{oops}}");
  });
});
