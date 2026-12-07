/**
 * Key-value abstraction over Redis: short mutexes, TTL "holds", rate-limit counters.
 *
 * IMPORTANT: Redis is an optimisation and a mutex, NOT the source of truth for availability.
 * Double-booking is prevented by the PostgreSQL exclusion constraint; if Redis is down the booking
 * flow degrades gracefully (see `safely()` callers) and the DB still guarantees correctness.
 */
import { randomUUID } from "node:crypto";
import type { Redis } from "ioredis";

export interface KeyValueStore {
  /** Try to take a mutex. Returns an ownership token, or null if someone else holds it. */
  acquireLock(key: string, ttlMs: number): Promise<string | null>;
  /** Release only if `token` still owns the lock (never frees someone else's lock after TTL expiry). */
  releaseLock(key: string, token: string): Promise<boolean>;
  set(key: string, value: string, ttlSec: number): Promise<void>;
  get(key: string): Promise<string | null>;
  del(key: string): Promise<void>;
  /** Fixed-window counter: increments and returns the new count; the window starts at the first hit. */
  incrWindow(key: string, windowSec: number): Promise<number>;
}

// ───────────────────────── in-memory (tests, local dev without Redis) ─────────────────────────

export class MemoryKeyValueStore implements KeyValueStore {
  private data = new Map<string, { value: string; expiresAt: number }>();
  constructor(private now: () => number = Date.now) {}

  private live(key: string) {
    const e = this.data.get(key);
    if (!e) return undefined;
    if (e.expiresAt <= this.now()) {
      this.data.delete(key);
      return undefined;
    }
    return e;
  }

  async acquireLock(key: string, ttlMs: number) {
    if (this.live(key)) return null;
    const token = randomUUID();
    this.data.set(key, { value: token, expiresAt: this.now() + ttlMs });
    return token;
  }

  async releaseLock(key: string, token: string) {
    const e = this.live(key);
    if (!e || e.value !== token) return false;
    this.data.delete(key);
    return true;
  }

  async set(key: string, value: string, ttlSec: number) {
    this.data.set(key, { value, expiresAt: this.now() + ttlSec * 1000 });
  }

  async get(key: string) {
    return this.live(key)?.value ?? null;
  }

  async del(key: string) {
    this.data.delete(key);
  }

  async incrWindow(key: string, windowSec: number) {
    const e = this.live(key);
    if (!e) {
      this.data.set(key, { value: "1", expiresAt: this.now() + windowSec * 1000 });
      return 1;
    }
    e.value = String(Number(e.value) + 1);
    return Number(e.value);
  }
}

// ───────────────────────── Redis ─────────────────────────

const RELEASE_SCRIPT = `if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end`;

export class RedisKeyValueStore implements KeyValueStore {
  constructor(private redis: Redis, private prefix = "tf:") {}

  async acquireLock(key: string, ttlMs: number) {
    const token = randomUUID();
    const res = await this.redis.set(this.prefix + key, token, "PX", ttlMs, "NX");
    return res === "OK" ? token : null;
  }

  async releaseLock(key: string, token: string) {
    const res = await this.redis.eval(RELEASE_SCRIPT, 1, this.prefix + key, token);
    return res === 1;
  }

  async set(key: string, value: string, ttlSec: number) {
    await this.redis.set(this.prefix + key, value, "EX", ttlSec);
  }

  async get(key: string) {
    return this.redis.get(this.prefix + key);
  }

  async del(key: string) {
    await this.redis.del(this.prefix + key);
  }

  async incrWindow(key: string, windowSec: number) {
    const k = this.prefix + key;
    const count = await this.redis.incr(k);
    if (count === 1) await this.redis.expire(k, windowSec);
    return count;
  }
}

/** Run a Redis-backed side step; on Redis failure log and return the fallback instead of failing the request. */
export async function safely<T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    console.error(`[kv] ${label} failed — continuing without Redis`, err instanceof Error ? err.message : err);
    return fallback;
  }
}
