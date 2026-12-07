import { describe, expect, it } from "vitest";
import { KYC_WATERMARK_TEXT, formatBytes, planResize, watermarkTiles } from "./prepare-upload";

describe("planResize", () => {
  it("shrinks the longest edge to the cap and keeps the aspect ratio", () => {
    expect(planResize(4000, 3000, 1600)).toMatchObject({ width: 1600, height: 1200 });
    expect(planResize(3000, 4000, 1600)).toMatchObject({ width: 1200, height: 1600 });
  });

  it("never upscales", () => {
    expect(planResize(800, 600, 1600)).toEqual({ width: 800, height: 600, scale: 1 });
  });

  it("rejects empty images and never returns a zero dimension", () => {
    expect(() => planResize(0, 100, 1600)).toThrow(RangeError);
    expect(planResize(10_000, 1, 100).height).toBe(1);
  });
});

describe("watermarkTiles", () => {
  const W = 1600;
  const H = 1000;
  const text = 700; // measured text width
  const font = 40;
  const { tiles, stepX, stepY } = watermarkTiles(W, H, text, font);

  it("covers the whole picture: every point is within one tile step of a tile (in the rotated frame)", () => {
    const angle = (-28 * Math.PI) / 180;
    // Map sample points of the image into the rotated frame (inverse of the canvas transform) and check coverage.
    for (const [px, py] of [[0, 0], [W, 0], [0, H], [W, H], [W / 2, H / 2], [W / 4, H * 0.8]] as const) {
      const dx = px - W / 2;
      const dy = py - H / 2;
      const rx = dx * Math.cos(-angle) - dy * Math.sin(-angle);
      const ry = dx * Math.sin(-angle) + dy * Math.cos(-angle);
      const near = tiles.some((t) => Math.abs(t.y - ry) <= stepY && ry >= t.y - stepY && Math.abs(t.x + text / 2 - rx) <= stepX);
      expect(near, `point ${px},${py}`).toBe(true);
    }
  });

  it("staggers alternate rows so seams don't line up", () => {
    const rows = new Map<number, number>();
    for (const t of tiles) if (!rows.has(t.y)) rows.set(t.y, t.x);
    const firsts = [...rows.values()];
    expect(firsts[1]! - firsts[0]!).toBeCloseTo(stepX / 2, 5);
  });

  it("repeats densely enough that no large region is clean", () => {
    expect(stepY).toBeLessThan(H / 4);
    expect(tiles.length).toBeGreaterThan(20);
  });
});

describe("helpers", () => {
  it("uses the exact watermark wording from the brief", () => {
    expect(KYC_WATERMARK_TEXT).toBe("For Timor Fleet Rental Verification Only");
  });

  it("formats sizes", () => {
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1)).toBe("1 KB");
    expect(formatBytes(1_572_864)).toBe("1.5 MB");
  });
});
