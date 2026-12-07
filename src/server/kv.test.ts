import { describe, expect, it } from "vitest";
import { MemoryKeyValueStore, safely } from "./kv";

describe("MemoryKeyValueStore", () => {
  it("a lock is exclusive until released or expired", async () => {
    let now = 1_000;
    const kv = new MemoryKeyValueStore(() => now);

    const a = await kv.acquireLock("lock:v1", 10_000);
    expect(a).toBeTruthy();
    expect(await kv.acquireLock("lock:v1", 10_000)).toBeNull(); // someone else holds it

    now += 10_001; // TTL passed → free again (a crashed holder can't block forever)
    expect(await kv.acquireLock("lock:v1", 10_000)).toBeTruthy();
  });

  it("only the owner can release (a stale holder must not free someone else's lock)", async () => {
    let now = 0;
    const kv = new MemoryKeyValueStore(() => now);
    const first = (await kv.acquireLock("k", 1000))!;
    now += 1001;
    const second = (await kv.acquireLock("k", 1000))!; // first one expired, second took over

    expect(await kv.releaseLock("k", first)).toBe(false);
    expect(await kv.acquireLock("k", 1000)).toBeNull(); // still held by `second`
    expect(await kv.releaseLock("k", second)).toBe(true);
    expect(await kv.acquireLock("k", 1000)).toBeTruthy();
  });

  it("set/get/del honour TTL", async () => {
    let now = 0;
    const kv = new MemoryKeyValueStore(() => now);
    await kv.set("hold:1", "1", 900);
    expect(await kv.get("hold:1")).toBe("1");
    now += 899_000;
    expect(await kv.get("hold:1")).toBe("1");
    now += 2_000;
    expect(await kv.get("hold:1")).toBeNull();
    await kv.set("x", "y", 60);
    await kv.del("x");
    expect(await kv.get("x")).toBeNull();
  });

  it("fixed-window counter resets after the window", async () => {
    let now = 0;
    const kv = new MemoryKeyValueStore(() => now);
    expect(await kv.incrWindow("rl", 60)).toBe(1);
    expect(await kv.incrWindow("rl", 60)).toBe(2);
    expect(await kv.incrWindow("rl", 60)).toBe(3);
    now += 61_000;
    expect(await kv.incrWindow("rl", 60)).toBe(1);
  });
});

describe("safely", () => {
  it("returns the value on success and the fallback (without throwing) on failure", async () => {
    expect(await safely("ok", async () => 42, 0)).toBe(42);
    const quiet = console.error;
    console.error = () => undefined;
    try {
      expect(await safely("down", () => Promise.reject(new Error("ECONNREFUSED")), "fallback")).toBe("fallback");
    } finally {
      console.error = quiet;
    }
  });
});
