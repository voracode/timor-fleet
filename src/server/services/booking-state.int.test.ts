import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../actor";
import { ApiError } from "../http";
import { MemoryKeyValueStore } from "../kv";
import { FakeObjectStorage } from "../storage/s3";
import { NOW, asAuthUser, auditActions, createCustomerWithKyc, createDriver, createUser, createVehicle, insertBooking, insertPayment } from "../testing/factories";
import { startTestDatabase, type TestDatabase } from "../testing/test-db";
import { holdKey } from "./holds";
import { transitionBooking } from "./booking-state";
import { createBooking } from "./booking";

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

const as = (u: { id: string; role: "CUSTOMER" | "ADMIN" | "DRIVER" | "OWNER" }): Actor => ({ kind: "user", id: u.id, role: u.role });
const go = (id: string, to: Parameters<typeof transitionBooking>[2], actor: Actor, opts = {}) =>
  transitionBooking({ db: t.db, kv }, id, to, actor, { now: NOW, ...opts });
const fail = async (p: Promise<unknown>) => (await p.then(() => null, (e: unknown) => e)) as ApiError;

async function world() {
  const customer = await createCustomerWithKyc(t.db, storage);
  const admin = await createUser(t.db, { role: "ADMIN" });
  const vehicle = await createVehicle(t.db);
  return { customer, admin, vehicle };
}

describe("cancelling", () => {
  it("lets the owner cancel, frees the vehicle, clears the hold and audits it with the cancellation window", async () => {
    const { customer, vehicle } = await world();
    const other = await createCustomerWithKyc(t.db, storage);
    const { booking } = await createBooking(
      { db: t.db, kv, config: { holdMinutes: 15, nikHashPepper: "pepper-pepper-pepper" } },
      asAuthUser(customer),
      { vehicleId: vehicle.id, serviceType: "SELF_DRIVE", start: "2026-12-10T09:00", end: "2026-12-12T09:00" },
      { now: NOW },
    );
    expect(await kv.get(holdKey(booking.id))).toBe("1");

    const res = await go(booking.id, "CANCELLED", as(customer), { reason: "plans changed" });
    expect(res).toMatchObject({ changed: true, from: "PENDING_PAYMENT" });
    expect(res.booking.status).toBe("CANCELLED");
    expect(res.booking.lockExpiresAt).toBeNull();
    expect(await kv.get(holdKey(booking.id))).toBeNull();

    const log = await t.db.auditLog.findFirstOrThrow({ where: { entityId: booking.id, action: "BOOKING_CANCELLED" } });
    expect(log.actorId).toBe(customer.id);
    expect(log.newValues).toMatchObject({ status: "CANCELLED", reason: "plans changed", pickupDay: "2026-12-10" });
    expect((log.newValues as { hoursBeforePickup: number }).hoursBeforePickup).toBeGreaterThan(70);

    // The slot is immediately bookable by someone else.
    const rebook = await createBooking(
      { db: t.db, kv, config: { holdMinutes: 15, nikHashPepper: "pepper-pepper-pepper" } },
      asAuthUser(other),
      { vehicleId: vehicle.id, serviceType: "SELF_DRIVE", start: "2026-12-10T09:00", end: "2026-12-12T09:00" },
      { now: NOW },
    );
    expect(rebook.booking.status).toBe("PENDING_PAYMENT");
  });

  it("is idempotent: cancelling twice changes nothing the second time", async () => {
    const { customer, vehicle } = await world();
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id });
    expect((await go(b.id, "CANCELLED", as(customer))).changed).toBe(true);
    expect((await go(b.id, "CANCELLED", as(customer))).changed).toBe(false);
    expect(await auditActions(t.db, b.id)).toEqual(["BOOKING_CANCELLED"]);
  });
});

describe("validity and authorisation", () => {
  it("rejects moves the state machine doesn't allow (409 INVALID_TRANSITION)", async () => {
    const { admin, customer, vehicle } = await world();
    const pending = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id });
    const e1 = await fail(go(pending.id, "ONGOING", as(admin)));
    expect(e1).toMatchObject({ status: 409, code: "INVALID_TRANSITION" });

    const done = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "COMPLETED", start: new Date("2026-11-01T00:00:00Z"), end: new Date("2026-11-03T00:00:00Z") });
    const e2 = await fail(go(done.id, "CANCELLED", as(admin)));
    expect(e2).toMatchObject({ status: 409, code: "INVALID_TRANSITION" });
  });

  it("customers cannot confirm; strangers get 404 (existence is not revealed)", async () => {
    const { admin, customer, vehicle } = await world();
    const stranger = await createCustomerWithKyc(t.db, storage);
    await insertPayment(t.db, { bookingId: (await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id })).id, amount: "80.00" });
    const b = await t.db.booking.findFirstOrThrow();

    expect(await fail(go(b.id, "CONFIRMED", as(customer)))).toMatchObject({ status: 403 });
    expect(await fail(go(b.id, "CANCELLED", as(stranger)))).toMatchObject({ status: 404 });
    expect((await go(b.id, "CONFIRMED", as(admin))).booking.status).toBe("CONFIRMED");
  });

  it("returns 404 for an unknown booking", async () => {
    const { admin } = await world();
    expect(await fail(go("00000000-0000-4000-8000-000000000000", "CONFIRMED", as(admin)))).toMatchObject({ status: 404 });
  });
});

describe("guards", () => {
  it("CONFIRMED requires the rental charge to be paid in full", async () => {
    const { admin, customer, vehicle } = await world();
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, total: "80.00" });

    expect(await fail(go(b.id, "CONFIRMED", as(admin)))).toMatchObject({ status: 422, code: "PAYMENT_INCOMPLETE" });
    await insertPayment(t.db, { bookingId: b.id, amount: "50.00" });
    expect(await fail(go(b.id, "CONFIRMED", as(admin)))).toMatchObject({ code: "PAYMENT_INCOMPLETE" }); // partial
    await insertPayment(t.db, { bookingId: b.id, amount: "30.00" });
    expect((await go(b.id, "CONFIRMED", as(admin))).booking.status).toBe("CONFIRMED");
  });

  it("a PENDING or unverified payment does not count", async () => {
    const { admin, customer, vehicle } = await world();
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id });
    await insertPayment(t.db, { bookingId: b.id, amount: "80.00", status: "PENDING_VERIFICATION", method: "BANK_TRANSFER" });
    expect(await fail(go(b.id, "CONFIRMED", as(admin)))).toMatchObject({ code: "PAYMENT_INCOMPLETE" });
  });

  it("ONGOING needs: check-out handover → deposit paid → KYC verified; COMPLETED needs a check-in", async () => {
    const { admin, vehicle } = await world();
    const unverified = await createCustomerWithKyc(t.db, storage, { verified: false });
    const b = await insertBooking(t.db, { customerId: unverified.id, vehicleId: vehicle.id, status: "CONFIRMED", deposit: "200.00" });

    expect(await fail(go(b.id, "ONGOING", as(admin)))).toMatchObject({ code: "CHECK_OUT_REQUIRED" });

    await t.db.handover.create({ data: { bookingId: b.id, vehicleId: vehicle.id, type: "CHECK_OUT", odometer: 10000, fuelLevel: "FULL", recordedById: admin.id } });
    expect(await fail(go(b.id, "ONGOING", as(admin)))).toMatchObject({ code: "DEPOSIT_REQUIRED" });

    await insertPayment(t.db, { bookingId: b.id, type: "DEPOSIT", amount: "200.00" });
    expect(await fail(go(b.id, "ONGOING", as(admin)))).toMatchObject({ code: "KYC_NOT_VERIFIED" });

    await t.db.customerProfile.update({ where: { userId: unverified.id }, data: { isVerified: true } });
    expect((await go(b.id, "ONGOING", as(admin))).booking.status).toBe("ONGOING");

    expect(await fail(go(b.id, "COMPLETED", as(admin)))).toMatchObject({ code: "CHECK_IN_REQUIRED" });
    await t.db.handover.create({ data: { bookingId: b.id, vehicleId: vehicle.id, type: "CHECK_IN", odometer: 10250, fuelLevel: "HALF", recordedById: admin.id } });
    expect((await go(b.id, "COMPLETED", as(admin))).booking.status).toBe("COMPLETED");
  });

  it("never starts a rental for a blacklisted self-drive customer, even if everything else is in order", async () => {
    const { admin, vehicle } = await world();
    const bad = await createCustomerWithKyc(t.db, storage, { blacklisted: true, verified: true });
    const b = await insertBooking(t.db, { customerId: bad.id, vehicleId: vehicle.id, status: "CONFIRMED" });
    await t.db.handover.create({ data: { bookingId: b.id, vehicleId: vehicle.id, type: "CHECK_OUT", odometer: 1, fuelLevel: "FULL", recordedById: admin.id } });
    await insertPayment(t.db, { bookingId: b.id, type: "DEPOSIT", amount: "200.00" });
    expect(await fail(go(b.id, "ONGOING", as(admin)))).toMatchObject({ code: "CUSTOMER_BLACKLISTED" });
  });

  it("with-driver rentals don't need renter KYC to start", async () => {
    const { admin, customer, vehicle } = await world();
    const driver = await createDriver(t.db);
    const noKyc = await createUser(t.db);
    const b = await insertBooking(t.db, { customerId: noKyc.id, vehicleId: vehicle.id, status: "CONFIRMED", serviceType: "WITH_DRIVER", driverId: driver.id });
    await t.db.handover.create({ data: { bookingId: b.id, vehicleId: vehicle.id, type: "CHECK_OUT", odometer: 1, fuelLevel: "FULL", recordedById: admin.id } });
    await insertPayment(t.db, { bookingId: b.id, type: "DEPOSIT", amount: "200.00" });
    void customer;
    expect((await go(b.id, "ONGOING", as(driver))).booking.status).toBe("ONGOING");
  });
});

describe("staff override of a guard", () => {
  it("lets admin waive the deposit with a written reason, and records BOTH events", async () => {
    const { admin, customer, vehicle } = await world();
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "CONFIRMED" });
    await t.db.handover.create({ data: { bookingId: b.id, vehicleId: vehicle.id, type: "CHECK_OUT", odometer: 1, fuelLevel: "FULL", recordedById: admin.id } });

    const res = await go(b.id, "ONGOING", as(admin), { override: { reason: "Corporate client, deposit invoiced" } });
    expect(res.booking.status).toBe("ONGOING");

    const actions = await auditActions(t.db, b.id);
    expect(actions).toEqual(expect.arrayContaining(["BOOKING_STATUS_CHANGED", "BOOKING_GUARD_OVERRIDDEN"]));
    const log = await t.db.auditLog.findFirstOrThrow({ where: { entityId: b.id, action: "BOOKING_GUARD_OVERRIDDEN" } });
    expect(log.actorId).toBe(admin.id);
    expect(log.newValues).toMatchObject({ guard: "DEPOSIT_REQUIRED", reason: "Corporate client, deposit invoiced" });
  });

  it("is refused without a real reason, for non-staff, and never skips the transition table", async () => {
    const { admin, customer, vehicle } = await world();
    const driver = await createDriver(t.db);
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "CONFIRMED", driverId: driver.id });
    await t.db.handover.create({ data: { bookingId: b.id, vehicleId: vehicle.id, type: "CHECK_OUT", odometer: 1, fuelLevel: "FULL", recordedById: admin.id } });

    expect(await fail(go(b.id, "ONGOING", as(admin), { override: { reason: "no" } }))).toMatchObject({ code: "DEPOSIT_REQUIRED" });
    expect(await fail(go(b.id, "ONGOING", as(driver), { override: { reason: "driver says it's fine" } }))).toMatchObject({ code: "DEPOSIT_REQUIRED" });

    const pending = await insertBooking(t.db, { customerId: customer.id, vehicleId: (await createVehicle(t.db)).id });
    expect(await fail(go(pending.id, "COMPLETED", as(admin), { override: { reason: "force it through" } }))).toMatchObject({ code: "INVALID_TRANSITION" });
  });
});

describe("concurrency", () => {
  it("two conflicting moves from the same state can't both win (compare-and-set)", async () => {
    const { admin, customer, vehicle } = await world();
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "CONFIRMED" });
    await t.db.handover.create({ data: { bookingId: b.id, vehicleId: vehicle.id, type: "CHECK_OUT", odometer: 1, fuelLevel: "FULL", recordedById: admin.id } });
    await insertPayment(t.db, { bookingId: b.id, type: "DEPOSIT", amount: "200.00" });

    // CONFIRMED → ONGOING and CONFIRMED → CANCELLED are mutually exclusive.
    const results = await Promise.allSettled([go(b.id, "ONGOING", as(admin)), go(b.id, "CANCELLED", as(customer))]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);

    const final = await t.db.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(["ONGOING", "CANCELLED"]).toContain(final.status);
    const changes = (await t.db.auditLog.findMany({ where: { entityId: b.id } })).filter((l) => l.action.startsWith("BOOKING_"));
    expect(changes).toHaveLength(1); // exactly one winner is recorded
  });

  it("a hold that expires cannot be resurrected by a late confirmation attempt", async () => {
    const { admin, customer, vehicle } = await world();
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "EXPIRED", lockExpiresAt: null });
    await insertPayment(t.db, { bookingId: b.id, amount: "80.00" });
    expect(await fail(go(b.id, "CONFIRMED", as(admin)))).toMatchObject({ code: "INVALID_TRANSITION" });
  });
});

describe("drivers", () => {
  it("only the assigned driver can start the trip; another driver doesn't even see it", async () => {
    const { admin, customer, vehicle } = await world();
    const mine = await createDriver(t.db);
    const other = await createDriver(t.db);
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "CONFIRMED", driverId: mine.id });
    await t.db.handover.create({ data: { bookingId: b.id, vehicleId: vehicle.id, type: "CHECK_OUT", odometer: 1, fuelLevel: "FULL", recordedById: admin.id } });
    await insertPayment(t.db, { bookingId: b.id, type: "DEPOSIT", amount: "200.00" });

    expect(await fail(go(b.id, "ONGOING", as(other)))).toMatchObject({ status: 404 });
    expect((await go(b.id, "ONGOING", as(mine))).booking.status).toBe("ONGOING");
  });
});
