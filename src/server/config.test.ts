import { describe, expect, it } from "vitest";
import { loadConfig } from "./config";

const base = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  AUTH_SECRET: "x".repeat(32),
  NIK_HASH_PEPPER: "y".repeat(16),
};

describe("loadConfig", () => {
  it("applies sensible defaults", () => {
    const c = loadConfig(base);
    expect(c).toMatchObject({ holdMinutes: 15, appUrl: "http://localhost:3000", isProduction: false });
    expect(c.s3).toBeUndefined();
    expect(c.stripe).toBeUndefined();
    expect(c.redisUrl).toBeUndefined();
  });

  it("treats empty strings from .env.example as unset", () => {
    const c = loadConfig({ ...base, REDIS_URL: "", S3_BUCKET: "", STRIPE_SECRET_KEY: "", CRON_SECRET: "", BOOKING_HOLD_MINUTES: "" });
    expect(c.redisUrl).toBeUndefined();
    expect(c.cronSecret).toBeUndefined();
    expect(c.holdMinutes).toBe(15);
  });

  it("refuses weak or missing secrets", () => {
    expect(() => loadConfig({ ...base, AUTH_SECRET: "short" })).toThrow(/AUTH_SECRET/);
    expect(() => loadConfig({ ...base, NIK_HASH_PEPPER: "short" })).toThrow(/NIK_HASH_PEPPER/);
    expect(() => loadConfig({ AUTH_SECRET: base.AUTH_SECRET, NIK_HASH_PEPPER: base.NIK_HASH_PEPPER })).toThrow();
  });

  it("only enables storage / Stripe when fully configured", () => {
    expect(loadConfig({ ...base, S3_BUCKET: "b", S3_ACCESS_KEY_ID: "k" }).s3).toBeUndefined();
    expect(loadConfig({ ...base, S3_BUCKET: "b", S3_ACCESS_KEY_ID: "k", S3_SECRET_ACCESS_KEY: "s" }).s3).toMatchObject({ bucket: "b", region: "auto" });
    expect(loadConfig({ ...base, STRIPE_SECRET_KEY: "sk" }).stripe).toBeUndefined();
    expect(loadConfig({ ...base, STRIPE_SECRET_KEY: "sk", STRIPE_WEBHOOK_SECRET: "wh" }).stripe).toEqual({ secretKey: "sk", webhookSecret: "wh" });
  });

  it("validates the hold length and strips a trailing slash from the app URL", () => {
    expect(() => loadConfig({ ...base, BOOKING_HOLD_MINUTES: "0" })).toThrow();
    expect(() => loadConfig({ ...base, BOOKING_HOLD_MINUTES: "999" })).toThrow();
    expect(loadConfig({ ...base, BOOKING_HOLD_MINUTES: "20", NEXT_PUBLIC_APP_URL: "https://timorfleet.tl/" })).toMatchObject({ holdMinutes: 20, appUrl: "https://timorfleet.tl" });
  });
});
