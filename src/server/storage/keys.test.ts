import { describe, expect, it } from "vitest";
import { PURPOSE_POLICIES, UPLOAD_PURPOSES, buildObjectKey, parseObjectKey } from "./keys";

const U = "3f2c1a9e-8b7d-4c6a-9e1f-0a1b2c3d4e5f";
const B = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

describe("buildObjectKey", () => {
  it("lays keys out as <root>/<yyyy>/<MM>/<owner>/<kind>-<uuid>.<ext> using the Dili month", () => {
    // 16:00Z on 31 Dec is already 1 Jan in Dili.
    const now = new Date("2026-12-31T16:00:00Z");
    expect(buildObjectKey("KYC_ID", { userId: U, contentType: "image/webp", now, id: "11111111-1111-4111-8111-111111111111" })).toBe(
      `kyc/2027/01/${U}/id-11111111-1111-4111-8111-111111111111.webp`,
    );
    expect(buildObjectKey("PAYMENT_PROOF", { userId: U, bookingId: B, contentType: "application/pdf", now, id: "11111111-1111-4111-8111-111111111111" })).toBe(
      `payments/2027/01/${B}/proof-11111111-1111-4111-8111-111111111111.pdf`,
    );
  });

  it("every purpose round-trips through parseObjectKey", () => {
    for (const purpose of UPLOAD_PURPOSES) {
      const policy = PURPOSE_POLICIES[purpose];
      const key = buildObjectKey(purpose, { userId: U, bookingId: B, contentType: policy.contentTypes[0]! });
      const parsed = parseObjectKey(key);
      expect(parsed, key).not.toBeNull();
      expect(parsed!.root).toBe(policy.root);
    }
  });

  it("refuses disallowed content types and missing booking ids", () => {
    expect(() => buildObjectKey("KYC_ID", { userId: U, contentType: "application/pdf" })).toThrow();
    expect(() => buildObjectKey("KYC_ID", { userId: U, contentType: "image/svg+xml" })).toThrow();
    expect(() => buildObjectKey("PAYMENT_PROOF", { userId: U, contentType: "image/png" })).toThrow(/bookingId/);
  });

  it("generates unguessable, unique file names", () => {
    const a = buildObjectKey("KYC_ID", { userId: U, contentType: "image/webp" });
    const b = buildObjectKey("KYC_ID", { userId: U, contentType: "image/webp" });
    expect(a).not.toBe(b);
  });
});

describe("parseObjectKey (strict allow-list)", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  it.each([
    "../etc/passwd",
    `kyc/2026/12/${U}/id-${id}.webp/../../x`,
    `kyc/2026/12/${U}/../${U}/id-${id}.webp`,
    `kyc/2026/12/${U}/id-${id}.exe`,
    `kyc/2026/12/${U}/id-${id}.WEBP`,
    `kyc/2026/12/${U}/proof-${id}.webp`, // wrong kind for the root
    `kyc/2026/12/${U.toUpperCase()}/id-${id}.webp`,
    `kyc/2026/12/${U}/id-${id}.webp?x=1`,
    `/kyc/2026/12/${U}/id-${id}.webp`,
    `kyc/2026/12/${U}/id-${id}.pdf`, // KYC is image-only
    `public/${id}.png`,
    "",
  ])("rejects %j", (bad) => {
    expect(parseObjectKey(bad)).toBeNull();
  });

  it("extracts the owner for access checks", () => {
    expect(parseObjectKey(`handovers/2026/12/${B}/photo-${id}.jpg`)).toEqual({ root: "handovers", bookingId: B, file: "photo" });
    expect(parseObjectKey(`expenses/2026/12/${U}/receipt-${id}.png`)).toEqual({ root: "expenses", userId: U, file: "receipt" });
  });
});
