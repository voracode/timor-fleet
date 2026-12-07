import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { VEHICLES } from "./vehicles";

const publicDir = path.resolve(import.meta.dirname, "../../public");
const ALLOWED_LICENSES = new Set(["CC0", "CC BY 4.0", "CC BY-SA 4.0"]);

describe("seed catalog", () => {
  it("has unique plates and sane prices", () => {
    expect(new Set(VEHICLES.map((v) => v.plateNumber)).size).toBe(VEHICLES.length);
    for (const v of VEHICLES) {
      expect(Number(v.basePricePerDay), v.model).toBeGreaterThan(0);
      expect(v.description.en.length, v.model).toBeGreaterThan(20);
    }
  });

  it("includes the requested Terrios and Mazda models", () => {
    const names = VEHICLES.map((v) => `${v.brand} ${v.model}`);
    expect(names).toContain("Daihatsu Terrios");
    expect(names.filter((n) => n.startsWith("Mazda")).length).toBeGreaterThanOrEqual(2);
  });
});

describe("catalog photos", () => {
  it("every vehicle has at least one photo", () => {
    for (const v of VEHICLES) expect(v.images.length, `${v.brand} ${v.model}`).toBeGreaterThan(0);
  });

  const all = VEHICLES.flatMap((v) => v.images.map((img) => ({ vehicle: `${v.brand} ${v.model}`, img })));
  const attribution = readFileSync(path.join(publicDir, "vehicles/ATTRIBUTION.md"), "utf8");

  it.each(all.map((x) => [x.img.key, x] as const))("%s is a valid, attributed free-licence image", (_key, { img }) => {
    const file = path.join(publicDir, img.key);
    expect(existsSync(file), "file exists").toBe(true);

    const head = readFileSync(file).subarray(0, 3);
    expect([...head], "JPEG magic bytes").toEqual([0xff, 0xd8, 0xff]);
    expect(statSync(file).size, "web-sized (< 1.5 MB)").toBeLessThan(1_500_000);

    expect(img.credit.trim(), "credit").not.toBe("");
    expect(img.alt.trim(), "alt text").not.toBe("");
    expect(ALLOWED_LICENSES.has(img.license), `licence ${img.license}`).toBe(true);
    expect(img.sourceUrl).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);

    // Documented in the attribution table (file path relative to public/vehicles/)
    expect(attribution).toContain(img.key.replace(/^vehicles\//, ""));
    expect(attribution).toContain(img.sourceUrl);
  });

  it("discloses the edit made to the Mazda2 photo (plate pixelated)", () => {
    const mazda2 = VEHICLES.find((v) => v.model === "Mazda2")?.images[0];
    expect(mazda2?.changes).toMatch(/plate pixelated/i);
    expect(attribution).toMatch(/mazda2-2020\/1-front\.jpg.*plate pixelated/);
  });

  it("has no photo files that are missing from the catalog data", () => {
    const listed = new Set(all.map((x) => x.img.key));
    const documented = [...attribution.matchAll(/`([^`]+\.jpg)`/g)].map((m) => `vehicles/${m[1]}`);
    for (const key of documented) expect(listed.has(key), key).toBe(true);
    expect(documented.length).toBe(listed.size);
  });
});
