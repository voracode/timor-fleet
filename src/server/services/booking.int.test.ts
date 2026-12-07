import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addHours, addMinutes } from "date-fns";
import { parseDiliLocal } from "@/lib/datetime/dili";
import { ApiError } from "../http";
import { isOverlapViolation } from "../db";
import { MemoryKeyValueStore, type KeyValueStore } from "../kv";
import { FakeObjectStorage } from "../storage/s3";
import { NOW, START, END, asAuthUser, auditActions, createCustomerWithKyc, createUser, createVehicle } from "../testing/factories";
import { startTestDatabase, type TestDatabase } from "../testing/test-db";
import { findAvailableVehicleIds } from "./availability";
import { createBooking } from "./booking";
import { expireStaleHolds, holdKey } from "./holds";

let t: TestDatabase;
let kv: MemoryKeyValueStore;
let storage: FakeObjectStorage;

beforeAll(async () => {
  t = await startTestDatabase();
}, 120_000);
afterAll(async () => {
  await t?.stop();
});
beforeEach(async () => {
  await t.reset();
  kv = new MemoryKeyValueStore();
  storage = new FakeObjectStorage();
});

const deps = (k: KeyValueStore = kv) => ({ db: t.db, kv: k, config: { holdMinutes: 15, nikHashPepper: "pepper-pepper-pepper" } });
const iso = (d: Date) => d.toISOString();

async function book(customer: Awaited<ReturnType<typeof createCustomerWithKyc>>, vehicleId: string, s = START, e = END, now = NOW, k: KeyValueStore = kv) {
  return createBooking(deps(k), asAuthUser(customer), { vehicleId, serviceType: "SELF_DRIVE", start: iso(s), end: iso(e) }, { now });
}

const expectApiError = async (p: Promise<unknown>, status: number, code: string) => {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(ApiError);
  expect((err as ApiError).status).toBe(status);
  expect((err as ApiError).code).toBe(code);
};

describe("createBooking", () => {
  it("creates a PENDING_PAYMENT booking with server-side pricing, buffer and a 15-minute hold", async () => {
    const v = await createVehicle(t.db, { basePricePerDay: "40.00", depositAmount: "200.00", bufferHours: 2 });
    const c = await createCustomerWithKyc(t.db, storage);

    const { booking, quote } = await book(c, v.id);

    expect(booking.status).toBe("PENDING_PAYMENT");
    expect(booking.bookingCode).toMatch(/^TF-\d{4}-[A-Z2-9]{6}$/);
    expect(quote.days).toBe(2);
    expect(booking.amounts).toEqual({ base: "80", extraFees: "0", overtime: "0", total: "80", deposit: "200" });
    expect(booking.effectiveEndTime).toBe(iso(addHours(END, 2)));
    expect(booking.lockExpiresAt).toBe(iso(addMinutes(NOW, 15)));
    expect(booking.currency).toBe("USD");
    expect(booking.timezone).toBe("Asia/Dili");
    expect(await kv.get(holdKey(booking.id))).toBe("1");
  });

  it("accepts Asia/Dili wall-clock input and stores the right UTC instants", async () => {
    const v = await createVehicle(t.db);
    const c = await createCustomerWithKyc(t.db, storage);
    const { booking } = await createBooking(deps(), asAuthUser(c), { vehicleId: v.id, serviceType: "WITH_DRIVER", start: "2026-12-10T09:00", end: "2026-12-12T09:00" }, { now: NOW });
    expect(booking.startTime).toBe("2026-12-10T00:00:00.000Z");
    expect(booking.endTime).toBe("2026-12-12T00:00:00.000Z");
  });

  it("requires KYC documents for self-drive but not for with-driver", async () => {
    const v = await createVehicle(t.db);
    const noKyc = await createUser(t.db);
    await expectApiError(book(noKyc as never, v.id), 422, "KYC_REQUIRED");
    const ok = await createBooking(deps(), asAuthUser(noKyc), { vehicleId: v.id, serviceType: "WITH_DRIVER", start: iso(START), end: iso(END) }, { now: NOW });
    expect(ok.booking.status).toBe("PENDING_PAYMENT");
  });

  it("blocks a blacklisted renter with a neutral message and raises an audit alert", async () => {
    const v = await createVehicle(t.db);
    const bad = await createCustomerWithKyc(t.db, storage, { blacklisted: true });
    const err = await book(bad, v.id).then(() => null, (e: ApiError) => e);
    expect(err?.code).toBe("BOOKING_NOT_ALLOWED");
    expect(err?.message).not.toMatch(/blacklist/i);
    expect(await auditActions(t.db)).toContain("BLACKLIST_MATCH");
  });

  it("blocks a NEW account that shares a blacklisted person's ID hash", async () => {
    const v = await createVehicle(t.db);
    await createCustomerWithKyc(t.db, storage, { blacklisted: true, nikHash: "same-person-hash" });
    const sneaky = await createCustomerWithKyc(t.db, storage, { nikHash: "same-person-hash" });
    await expectApiError(book(sneaky, v.id), 403, "BOOKING_NOT_ALLOWED");
  });

  it.each([
    ["end before start", iso(END), iso(START), "END_BEFORE_START"],
    ["pick-up too soon", iso(addMinutes(NOW, 10)), iso(addHours(NOW, 30)), "START_TOO_SOON"],
    ["too short", iso(START), iso(addHours(START, 2)), "RENTAL_TOO_SHORT"],
  ])("rejects an invalid window: %s", async (_n, s, e, code) => {
    const v = await createVehicle(t.db);
    const c = await createCustomerWithKyc(t.db, storage);
    await expectApiError(createBooking(deps(), asAuthUser(c), { vehicleId: v.id, serviceType: "SELF_DRIVE", start: s, end: e }, { now: NOW }), 422, code);
  });
});

describe("anti-double-booking", () => {
  it("rejects an overlapping booking for the same vehicle", async () => {
    const v = await createVehicle(t.db);
    const a = await createCustomerWithKyc(t.db, storage);
    const b = await createCustomerWithKyc(t.db, storage);
    await book(a, v.id);
    await expectApiError(book(b, v.id, addHours(START, 24), addHours(END, 24)), 409, "VEHICLE_UNAVAILABLE");
  });

  it("enforces the post-rental buffer: back-to-back is allowed only from the buffer end", async () => {
    const v = await createVehicle(t.db, { bufferHours: 2 });
    const a = await createCustomerWithKyc(t.db, storage);
    const b = await createCustomerWithKyc(t.db, storage);
    const c = await createCustomerWithKyc(t.db, storage);
    await book(a, v.id); // ends 09:00, free again at 11:00 (Dili)

    const bufferEnd = addHours(END, 2);
    await expectApiError(book(b, v.id, addMinutes(bufferEnd, -1), addHours(bufferEnd, 24)), 409, "VEHICLE_UNAVAILABLE");
    const ok = await book(c, v.id, bufferEnd, addHours(bufferEnd, 24));
    expect(ok.booking.status).toBe("PENDING_PAYMENT");
  });

  it("lets only ONE of many simultaneous customers book the same vehicle", async () => {
    const v = await createVehicle(t.db);
    const customers = await Promise.all(Array.from({ length: 8 }, () => createCustomerWithKyc(t.db, storage)));

    const results = await Promise.allSettled(customers.map((c) => book(c, v.id)));
    const wins = results.filter((r) => r.status === "fulfilled");
    const losses = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");

    expect(wins).toHaveLength(1);
    for (const l of losses) {
      expect(l.reason).toBeInstanceOf(ApiError);
      expect(["VEHICLE_UNAVAILABLE", "VEHICLE_BUSY"]).toContain((l.reason as ApiError).code);
    }
    expect(await t.db.booking.count({ where: { vehicleId: v.id, status: "PENDING_PAYMENT" } })).toBe(1);
  });

  it("still never double-books when Redis is completely down (the DB constraint is the guarantee)", async () => {
    const brokenKv: KeyValueStore = {
      acquireLock: () => Promise.reject(new Error("ECONNREFUSED")),
      releaseLock: () => Promise.reject(new Error("ECONNREFUSED")),
      set: () => Promise.reject(new Error("ECONNREFUSED")),
      get: () => Promise.reject(new Error("ECONNREFUSED")),
      del: () => Promise.reject(new Error("ECONNREFUSED")),
      incrWindow: () => Promise.reject(new Error("ECONNREFUSED")),
    };
    const v = await createVehicle(t.db);
    const customers = await Promise.all(Array.from({ length: 8 }, () => createCustomerWithKyc(t.db, storage)));

    const results = await Promise.allSettled(customers.map((c) => book(c, v.id, START, END, NOW, brokenKv)));

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of results) {
      if (r.status === "rejected") expect((r.reason as ApiError).code).toBe("VEHICLE_UNAVAILABLE");
    }
    expect(await t.db.booking.count({ where: { vehicleId: v.id } })).toBe(1);
  });

  it("the database itself rejects an overlap written behind the application's back", async () => {
    const v = await createVehicle(t.db);
    const a = await createUser(t.db);
    const base = {
      vehicleId: v.id, customerId: a.id, serviceType: "SELF_DRIVE" as const, startTime: START, endTime: END,
      effectiveEndTime: addHours(END, 2), baseAmount: "80.00", totalAmount: "80.00", status: "CONFIRMED" as const,
    };
    await t.db.booking.create({ data: { ...base, bookingCode: "TF-2612-AAAAAA" } });
    const err = await t.db.booking.create({ data: { ...base, bookingCode: "TF-2612-BBBBBB" } }).then(() => null, (e: unknown) => e);
    expect(err).not.toBeNull();
    expect(isOverlapViolation(err)).toBe(true);
  });
});

describe("checkout hold expiry", () => {
  it("frees the slot lazily: a customer can book right after a stale hold, no cron needed", async () => {
    const v = await createVehicle(t.db);
    const a = await createCustomerWithKyc(t.db, storage);
    const b = await createCustomerWithKyc(t.db, storage);
    const first = await book(a, v.id);

    // 16 minutes later A never paid; B arrives.
    const later = addMinutes(NOW, 16);
    expect(await findAvailableVehicleIds(t.db, { start: START, end: END, now: later })).toContain(v.id);
    const second = await book(b, v.id, START, END, later);

    expect(second.booking.status).toBe("PENDING_PAYMENT");
    const stale = await t.db.booking.findUniqueOrThrow({ where: { id: first.booking.id } });
    expect(stale.status).toBe("EXPIRED");
    expect(await auditActions(t.db, first.booking.id)).toEqual(["BOOKING_STATUS_CHANGED"]);
  });

  it("the sweeper expires only overdue holds, and concurrent sweeps audit each booking once", async () => {
    const v1 = await createVehicle(t.db);
    const v2 = await createVehicle(t.db);
    const a = await createCustomerWithKyc(t.db, storage);
    const b = await createCustomerWithKyc(t.db, storage);
    const old = await book(a, v1.id);
    const fresh = await book(b, v2.id, START, END, addMinutes(NOW, 14)); // hold runs to NOW+29

    const at = addMinutes(NOW, 20);
    const runs = await Promise.all([1, 2, 3].map(() => expireStaleHolds({ db: t.db, kv }, { now: at })));

    expect(runs.flat()).toEqual([old.booking.id]); // exactly one worker claimed it
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: fresh.booking.id } })).status).toBe("PENDING_PAYMENT");
    expect(await auditActions(t.db, old.booking.id)).toHaveLength(1);
    expect(await kv.get(holdKey(old.booking.id))).toBeNull();
  });
});

describe("availability search", () => {
  it("excludes vehicles in maintenance on the requested days, and non-ACTIVE vehicles", async () => {
    const free = await createVehicle(t.db);
    const serviced = await createVehicle(t.db);
    const retired = await createVehicle(t.db, { status: "RETIRED" });
    await t.db.vehicleMaintenance.create({
      data: { vehicleId: serviced.id, type: "ROUTINE_SERVICE", scheduledDate: new Date("2026-12-11T00:00:00Z"), status: "SCHEDULED" },
    });

    const ids = await findAvailableVehicleIds(t.db, { start: START, end: END, now: NOW });
    expect(ids).toContain(free.id);
    expect(ids).not.toContain(serviced.id);
    expect(ids).not.toContain(retired.id);

    // Same vehicle is fine on days without maintenance.
    const later = await findAvailableVehicleIds(t.db, { start: parseDiliLocal("2026-12-20T09:00"), end: parseDiliLocal("2026-12-21T09:00"), now: NOW });
    expect(later).toContain(serviced.id);
  });

  it("applies each vehicle's own buffer when matching the requested window", async () => {
    const small = await createVehicle(t.db, { bufferHours: 0 });
    const big = await createVehicle(t.db, { bufferHours: 6 });
    const other = await createCustomerWithKyc(t.db, storage);
    // Someone already holds both vehicles from Dec 12 12:00 Dili onward.
    const nextStart = parseDiliLocal("2026-12-12T12:00");
    for (const veh of [small, big]) {
      await t.db.booking.create({
        data: {
          bookingCode: `TF-2612-${veh.id.slice(0, 6).toUpperCase().replace(/[^A-Z2-9]/g, "X")}`,
          vehicleId: veh.id, customerId: other.id, serviceType: "SELF_DRIVE", startTime: nextStart,
          endTime: addHours(nextStart, 24), effectiveEndTime: addHours(nextStart, 26), baseAmount: "40.00", totalAmount: "40.00", status: "CONFIRMED",
        },
      });
    }
    // We want Dec 10 09:00 → Dec 12 09:00. +buffer: small ends 09:00 (free), big ends 15:00 (collides with 12:00).
    const ids = await findAvailableVehicleIds(t.db, { start: START, end: END, now: NOW });
    expect(ids).toContain(small.id);
    expect(ids).not.toContain(big.id);
  });
});
