/**
 * Validated server configuration. Parsed lazily so `next build` and unit tests don't need secrets.
 * Services receive an `AppConfig` (dependency injection), tests pass their own.
 */
import { z } from "zod";

const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(emptyToUndefined, schema.optional());

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  REDIS_URL: optional(z.string()),

  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  NIK_HASH_PEPPER: z.string().min(16, "NIK_HASH_PEPPER must be at least 16 characters"),
  CRON_SECRET: optional(z.string().min(16)),
  NEXT_PUBLIC_APP_URL: z.preprocess(emptyToUndefined, z.string().url().default("http://localhost:3000")),

  BOOKING_HOLD_MINUTES: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(60).default(15)),

  S3_ENDPOINT: optional(z.string().url()),
  S3_REGION: z.preprocess(emptyToUndefined, z.string().default("auto")),
  S3_BUCKET: optional(z.string()),
  S3_ACCESS_KEY_ID: optional(z.string()),
  S3_SECRET_ACCESS_KEY: optional(z.string()),

  STRIPE_SECRET_KEY: optional(z.string()),
  STRIPE_WEBHOOK_SECRET: optional(z.string()),

  NODE_ENV: z.string().optional(),
});

export type AppConfig = {
  databaseUrl: string;
  redisUrl?: string;
  authSecret: string;
  nikHashPepper: string;
  cronSecret?: string;
  appUrl: string;
  isProduction: boolean;
  /** Length of the checkout hold on a PENDING_PAYMENT booking. */
  holdMinutes: number;
  s3?: { endpoint?: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string };
  stripe?: { secretKey: string; webhookSecret: string };
};

export function loadConfig(env: Record<string, string | undefined> = process.env): AppConfig {
  const e = schema.parse(env);
  return {
    databaseUrl: e.DATABASE_URL,
    redisUrl: e.REDIS_URL,
    authSecret: e.AUTH_SECRET,
    nikHashPepper: e.NIK_HASH_PEPPER,
    cronSecret: e.CRON_SECRET,
    appUrl: e.NEXT_PUBLIC_APP_URL.replace(/\/$/, ""),
    isProduction: e.NODE_ENV === "production",
    holdMinutes: e.BOOKING_HOLD_MINUTES,
    s3:
      e.S3_BUCKET && e.S3_ACCESS_KEY_ID && e.S3_SECRET_ACCESS_KEY
        ? {
            endpoint: e.S3_ENDPOINT,
            region: e.S3_REGION,
            bucket: e.S3_BUCKET,
            accessKeyId: e.S3_ACCESS_KEY_ID,
            secretAccessKey: e.S3_SECRET_ACCESS_KEY,
          }
        : undefined,
    stripe:
      e.STRIPE_SECRET_KEY && e.STRIPE_WEBHOOK_SECRET
        ? { secretKey: e.STRIPE_SECRET_KEY, webhookSecret: e.STRIPE_WEBHOOK_SECRET }
        : undefined,
  };
}
