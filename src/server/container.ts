/**
 * Composition root: builds the long-lived dependencies once per server process.
 * Services never import this; they receive what they need as arguments (so tests inject fakes).
 * Only route handlers call getContainer().
 */
import path from "node:path";
import Redis from "ioredis";
import { loadConfig, type AppConfig } from "./config";
import { createDb, type Db } from "./db";
import { MemoryKeyValueStore, RedisKeyValueStore, type KeyValueStore } from "./kv";
import { StripeSdkGateway, type StripeGateway } from "./payments/gateway";
import { LocalDiskStorage } from "./storage/local";
import { S3ObjectStorage, type ObjectStorage } from "./storage/s3";
import { ApiError } from "./http";

export type Container = {
  config: AppConfig;
  db: Db;
  kv: KeyValueStore;
  storage?: ObjectStorage;
  stripe?: StripeGateway;
};

let instance: Container | undefined;

export function getContainer(): Container {
  if (instance) return instance;
  const config = loadConfig();

  let kv: KeyValueStore;
  if (config.redisUrl) {
    const redis = new Redis(config.redisUrl, {
      // Fail fast instead of queueing commands while Redis is down: callers degrade gracefully (see kv.safely).
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 2000,
    });
    redis.on("error", (e) => console.error("[redis]", e.message));
    kv = new RedisKeyValueStore(redis);
  } else if (config.isProduction) {
    throw new Error("REDIS_URL is required in production (booking locks and rate limits)");
  } else {
    console.warn("[kv] REDIS_URL not set — using an in-memory store (single process, development only)");
    kv = new MemoryKeyValueStore();
  }

  let storage: ObjectStorage | undefined;
  if (config.s3) storage = new S3ObjectStorage(config.s3);
  else if (!config.isProduction) {
    console.warn("[storage] S3 not configured — using signed local-disk storage in .dev-storage (development only)");
    storage = new LocalDiskStorage(path.join(process.cwd(), ".dev-storage"), config.appUrl, config.authSecret);
  }

  instance = {
    config,
    db: createDb(config.databaseUrl),
    kv,
    storage,
    stripe: config.stripe ? new StripeSdkGateway(config.stripe) : undefined,
  };
  return instance;
}

/** Test hook. */
export function setContainer(c: Container | undefined) {
  instance = c;
}

export const needStorage = (c: Container): ObjectStorage => {
  if (!c.storage) throw new ApiError(503, "STORAGE_UNAVAILABLE", "File storage is not configured");
  return c.storage;
};
