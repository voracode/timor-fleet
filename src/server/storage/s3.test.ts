import { describe, expect, it } from "vitest";
import { S3ObjectStorage } from "./s3";

// Presigning is a pure local computation (no network), so the real S3 implementation can be tested offline.
const storage = new S3ObjectStorage({
  endpoint: "http://localhost:9000",
  region: "auto",
  bucket: "timor-fleet-private",
  accessKeyId: "AKIATESTTESTTESTTEST",
  secretAccessKey: "secret-secret-secret-secret-secret-1234",
});

describe("S3ObjectStorage presigning", () => {
  it("upload URLs expire quickly and bind the content type and size into the signature", async () => {
    const { url, headers } = await storage.presignUpload("kyc/2026/12/u/id-x.webp", {
      contentType: "image/webp",
      contentLength: 123_456,
      expiresSec: 300,
    });
    const u = new URL(url);
    expect(u.pathname).toBe("/timor-fleet-private/kyc/2026/12/u/id-x.webp"); // path-style (MinIO / R2 friendly)
    expect(u.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(u.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    const signed = (u.searchParams.get("X-Amz-SignedHeaders") ?? "").split(";");
    expect(signed).toContain("content-type");
    expect(signed).toContain("content-length");
    expect(headers).toEqual({ "Content-Type": "image/webp" });
    expect(url).not.toContain("secret-secret"); // the secret key never appears in a URL
  });

  it("download URLs are signed GETs with the requested lifetime", async () => {
    const url = new URL(await storage.presignDownload("payments/2026/12/b/proof-x.jpg", { expiresSec: 300 }));
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changing the object key invalidates a signature (different key → different signature)", async () => {
    const a = new URL(await storage.presignDownload("kyc/a", { expiresSec: 300 })).searchParams.get("X-Amz-Signature");
    const b = new URL(await storage.presignDownload("kyc/b", { expiresSec: 300 })).searchParams.get("X-Amz-Signature");
    expect(a).not.toBe(b);
  });
});
