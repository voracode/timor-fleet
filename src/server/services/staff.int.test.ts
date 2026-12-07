import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addHours, addMinutes } from "date-fns";
import type { ApiError } from "../http";
import { buildObjectKey } from "../storage/keys";
import { FakeObjectStorage } from "../storage/s3";
import { END, NOW, START, asAuthUser, auditActions, createCustomerWithKyc, createDriver, createUser, createVehicle, insertBooking, insertPayment } from "../testing/factories";
import { startTestDatabase, type TestDatabase } from "../testing/test-db";
import { recordHandover, type HandoverInput } from "./handover";
import { assignDriver, blacklistInput, recordExpense, reviewKyc, setBlacklist, updateTripStatus } from "./staff";

let t: TestDatabase;
let storage: FakeObjectStorage;

beforeAll(async () => {
  t = await startTestDatabase();
}, 120_000);
afterAll(async () => {
  await t?.stop();
});
beforeEach(async () => {
  await t.reset();
  storage = new FakeObjectStorage();
});

const fail = async (p: Promise<unknown>) => (await p.then(() => null, (e: unknown) => e)) as ApiError;
const u = asAuthUser;

async function world() {
  const admin = await createUser(t.db, { role: "ADMIN" });
  const customer = await createCustomerWithKyc(t.db, storage);
  const vehicle = await createVehicle(t.db);
  return { admin, customer, vehicle };
}

/** A fully-valid handover payload with uploaded photo + signature for `bookingId`. */
function handoverBody(bookingId: string, userId: string, over: Partial<HandoverInput> = {}): HandoverInput {
  const photo = buildObjectKey("HANDOVER_PHOTO", { userId, bookingId, contentType: "image/jpeg", now: NOW });
  const sig = buildObjectKey("SIGNATURE", { userId, bookingId, contentType: "image/png", now: NOW });
  storage.simulateUpload(photo, 200_000, "image/jpeg");
  storage.simulateUpload(sig, 20_000, "image/png");
  return {
    type: "CHECK_OUT",
    odometer: 10_050,
    fuelLevel: "FULL",
    checklist: { stnk: true, spareTire: true, jack: true, firstAidKit: false },
    photoKeys: [photo],
    signatureKey: sig,
    advance: true,
    ...over,
  };
}

const confirmedWithDeposit = async (customerId: string, vehicleId: string, extra: Parameters<typeof insertBooking>[1] extends infer T ? Partial<T> : never = {}) => {
  const b = await insertBooking(t.db, { customerId, vehicleId, status: "CONFIRMED", ...extra });
  await insertPayment(t.db, { bookingId: b.id, type: "DEPOSIT", amount: "200.00" });
  return b;
};

describe("check-out handover", () => {
  it("records everything and starts the rental in one step", async () => {
    const { admin, customer, vehicle } = await world();
    const b = await confirmedWithDeposit(customer.id, vehicle.id);

    const r = await recordHandover({ db: t.db, storage }, u(admin), b.id, handoverBody(b.id, admin.id), { now: NOW });
    expect(r.bookingStatus).toBe("ONGOING");

    const h = await t.db.handover.findUniqueOrThrow({ where: { id: r.handoverId } });
    expect(h).toMatchObject({ type: "CHECK_OUT", odometer: 10_050, fuelLevel: "FULL", recordedById: admin.id });
    expect(h.checklistJson).toMatchObject({ stnk: true, firstAidKit: false });
    expect(h.customerSignatureKey).toContain("/signature-");
    expect((h.photoKeysJson as string[]).length).toBe(1);
    expect((await t.db.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } })).currentOdometer).toBe(10_050);
    expect(await auditActions(t.db, b.id)).toEqual(expect.arrayContaining(["BOOKING_STATUS_CHANGED", "HANDOVER_CHECK_OUT"]));
  });

  it("is all-or-nothing: if a guard fails (deposit unpaid) nothing is saved", async () => {
    const { admin, customer, vehicle } = await world();
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "CONFIRMED" });

    expect(await fail(recordHandover({ db: t.db, storage }, u(admin), b.id, handoverBody(b.id, admin.id), { now: NOW }))).toMatchObject({ code: "DEPOSIT_REQUIRED" });
    expect(await t.db.handover.count()).toBe(0);
    expect((await t.db.vehicle.findUniqueOrThrow({ where: { id: vehicle.id } })).currentOdometer).toBe(10_000); // unchanged
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CONFIRMED");
  });

  it("staff can waive the deposit with a reason (audited); drivers cannot", async () => {
    const { admin, customer, vehicle } = await world();
    const driver = await createDriver(t.db);
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "CONFIRMED", serviceType: "WITH_DRIVER", driverId: driver.id });

    const asDriver = handoverBody(b.id, driver.id, { override: { reason: "driver says ok" } });
    expect(await fail(recordHandover({ db: t.db, storage }, u(driver), b.id, asDriver, { now: NOW }))).toMatchObject({ status: 403 });

    const r = await recordHandover({ db: t.db, storage }, u(admin), b.id, handoverBody(b.id, admin.id, { override: { reason: "Corporate client, invoiced" } }), { now: NOW });
    expect(r.bookingStatus).toBe("ONGOING");
    expect(await auditActions(t.db, b.id)).toContain("BOOKING_GUARD_OVERRIDDEN");
  });

  it("the assigned driver can do it; another driver, and the customer, cannot", async () => {
    const { customer, vehicle } = await world();
    const mine = await createDriver(t.db);
    const other = await createDriver(t.db);
    const b = await confirmedWithDeposit(customer.id, vehicle.id, { serviceType: "WITH_DRIVER", driverId: mine.id });

    expect(await fail(recordHandover({ db: t.db, storage }, u(other), b.id, handoverBody(b.id, other.id), { now: NOW }))).toMatchObject({ status: 404 });
    expect(await fail(recordHandover({ db: t.db, storage }, u(customer), b.id, handoverBody(b.id, customer.id), { now: NOW }))).toMatchObject({ status: 404 });
    expect((await recordHandover({ db: t.db, storage }, u(mine), b.id, handoverBody(b.id, mine.id), { now: NOW })).bookingStatus).toBe("ONGOING");
  });

  it("validates the form: checklist answered, keys belong to this booking, objects exist, odometer sane, right state", async () => {
    const { admin, customer, vehicle } = await world();
    const b = await confirmedWithDeposit(customer.id, vehicle.id);
    const run = (body: HandoverInput) => fail(recordHandover({ db: t.db, storage }, u(admin), b.id, body, { now: NOW }));

    expect(await run(handoverBody(b.id, admin.id, { checklist: { stnk: true } }))).toMatchObject({ code: "CHECKLIST_INCOMPLETE" });
    expect(await run(handoverBody(b.id, admin.id, { odometer: 9_000 }))).toMatchObject({ code: "ODOMETER_TOO_LOW" });

    const foreign = buildObjectKey("HANDOVER_PHOTO", { userId: admin.id, bookingId: "11111111-1111-4111-8111-111111111111", contentType: "image/jpeg", now: NOW });
    storage.simulateUpload(foreign, 1000, "image/jpeg");
    expect(await run(handoverBody(b.id, admin.id, { photoKeys: [foreign] }))).toMatchObject({ status: 400 });

    const ghost = buildObjectKey("SIGNATURE", { userId: admin.id, bookingId: b.id, contentType: "image/png", now: NOW });
    expect(await run(handoverBody(b.id, admin.id, { signatureKey: ghost }))).toMatchObject({ code: "UPLOAD_MISSING" });

    const pending = await insertBooking(t.db, { customerId: customer.id, vehicleId: (await createVehicle(t.db)).id });
    expect(await fail(recordHandover({ db: t.db, storage }, u(admin), pending.id, handoverBody(pending.id, admin.id), { now: NOW }))).toMatchObject({ code: "INVALID_BOOKING_STATE" });
  });

  it("refuses a second check-out for the same vehicle and booking", async () => {
    const { admin, customer, vehicle } = await world();
    const b = await confirmedWithDeposit(customer.id, vehicle.id);
    await t.db.handover.create({ data: { bookingId: b.id, vehicleId: vehicle.id, type: "CHECK_OUT", odometer: 10_000, fuelLevel: "FULL", recordedById: admin.id } });
    expect(await fail(recordHandover({ db: t.db, storage }, u(admin), b.id, handoverBody(b.id, admin.id), { now: NOW }))).toMatchObject({ code: "HANDOVER_EXISTS" });
  });
});

describe("check-in handover and overtime", () => {
  async function ongoing() {
    const w = await world();
    const b = await insertBooking(t.db, { customerId: w.customer.id, vehicleId: w.vehicle.id, status: "ONGOING", start: START, end: END, total: "80.00" });
    await t.db.handover.create({ data: { bookingId: b.id, vehicleId: w.vehicle.id, type: "CHECK_OUT", odometer: 10_000, fuelLevel: "FULL", recordedById: w.admin.id } });
    return { ...w, b };
  }
  const checkIn = (w: Awaited<ReturnType<typeof ongoing>>, now: Date, over: Partial<HandoverInput> = {}) =>
    recordHandover({ db: t.db, storage }, u(w.admin), w.b.id, handoverBody(w.b.id, w.admin.id, { type: "CHECK_IN", odometer: 10_300, fuelLevel: "HALF", ...over }), { now });

  it("on-time return: no overtime, booking COMPLETED", async () => {
    const w = await ongoing();
    const r = await checkIn(w, addMinutes(END, -20));
    expect(r).toMatchObject({ bookingStatus: "COMPLETED", overtime: { hours: 0, fee: "0.00", waived: false } });
    const b = await t.db.booking.findUniqueOrThrow({ where: { id: w.b.id } });
    expect(b.totalAmount.toString()).toBe("80");
    expect((await t.db.vehicle.findUniqueOrThrow({ where: { id: w.vehicle.id } })).currentOdometer).toBe(10_300);
  });

  it("late return: 30-minute grace, then every started hour at the overtime rate ($5/h), added to the total", async () => {
    const w = await ongoing();
    const r = await checkIn(w, addMinutes(END, 130)); // 2h10m late − 30m grace = 100 min → 2 h
    expect(r.overtime).toEqual({ hours: 2, fee: "10.00", waived: false });
    const b = await t.db.booking.findUniqueOrThrow({ where: { id: w.b.id } });
    expect(b.overtimeFee.toString()).toBe("10");
    expect(b.totalAmount.toString()).toBe("90"); // 80 + 10
  });

  it("within grace is free; just over grace is one hour", async () => {
    const a = await ongoing();
    expect((await checkIn(a, addMinutes(END, 30))).overtime?.hours).toBe(0);
    await t.reset();
    const b = await ongoing();
    expect((await checkIn(b, addMinutes(END, 31))).overtime?.hours).toBe(1);
  });

  it("staff can waive overtime with a reason; it is audited with the amount that was waived", async () => {
    const w = await ongoing();
    const r = await checkIn(w, addHours(END, 4), { waiveOvertime: { reason: "Our delay at the airport" } });
    expect(r.overtime).toEqual({ hours: 4, fee: "0.00", waived: true });
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: w.b.id } })).totalAmount.toString()).toBe("80");
    const log = await t.db.auditLog.findFirstOrThrow({ where: { action: "OVERTIME_WAIVED" } });
    expect(log.oldValues).toMatchObject({ overtimeFee: "20.00", hours: 4 });
    expect(log.newValues).toMatchObject({ reason: "Our delay at the airport" });
  });

  it("odometer can't be lower than at check-out", async () => {
    const w = await ongoing();
    expect(await fail(checkIn(w, END, { odometer: 9_990 }))).toMatchObject({ code: "ODOMETER_TOO_LOW" });
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: w.b.id } })).status).toBe("ONGOING");
  });
});

describe("KYC review and blacklist", () => {
  it("approval verifies; rejection clears the documents so the customer must re-upload; both audited", async () => {
    const { admin } = await world();
    const a = await createCustomerWithKyc(t.db, storage, { verified: false });
    const b = await createCustomerWithKyc(t.db, storage, { verified: false });

    expect(await reviewKyc(t.db, u(admin), a.id, { approve: true })).toEqual({ customerId: a.id, isVerified: true });
    expect((await t.db.customerProfile.findUniqueOrThrow({ where: { userId: a.id } })).isVerified).toBe(true);

    await reviewKyc(t.db, u(admin), b.id, { approve: false, note: "licence unreadable" });
    expect(await t.db.customerProfile.findUniqueOrThrow({ where: { userId: b.id } })).toMatchObject({ isVerified: false, ktpObjectKey: null, simObjectKey: null });
    expect(await auditActions(t.db)).toEqual(expect.arrayContaining(["KYC_VERIFIED", "KYC_REJECTED"]));
  });

  it("can't verify a blacklisted customer, nor someone with no documents; customers can't review", async () => {
    const { admin, customer } = await world();
    const bad = await createCustomerWithKyc(t.db, storage, { blacklisted: true, verified: false });
    expect(await fail(reviewKyc(t.db, u(admin), bad.id, { approve: true }))).toMatchObject({ code: "CUSTOMER_BLACKLISTED" });
    const none = await createUser(t.db);
    expect(await fail(reviewKyc(t.db, u(admin), none.id, { approve: true }))).toMatchObject({ code: "NO_KYC_SUBMITTED" });
    expect(await fail(reviewKyc(t.db, u(customer), bad.id, { approve: true }))).toMatchObject({ status: 403 });
  });

  it("blacklisting needs a reason, is audited with before/after, and can be reversed", async () => {
    const { admin } = await world();
    const c = await createCustomerWithKyc(t.db, storage);
    expect(blacklistInput.safeParse({ blacklisted: true }).success).toBe(false);
    expect(blacklistInput.safeParse({ blacklisted: true, reason: "Returned with major damage" }).success).toBe(true);

    await setBlacklist(t.db, u(admin), c.id, { blacklisted: true, reason: "Returned with major damage" }, "10.0.0.5");
    expect(await t.db.customerProfile.findUniqueOrThrow({ where: { userId: c.id } })).toMatchObject({ isBlacklisted: true, blacklistReason: "Returned with major damage" });
    const log = await t.db.auditLog.findFirstOrThrow({ where: { action: "CUSTOMER_BLACKLISTED" } });
    expect(log).toMatchObject({ actorId: admin.id, entityId: c.id, ipAddress: "10.0.0.5" });
    expect(log.oldValues).toMatchObject({ isBlacklisted: false });

    await setBlacklist(t.db, u(admin), c.id, { blacklisted: false });
    expect((await t.db.customerProfile.findUniqueOrThrow({ where: { userId: c.id } })).isBlacklisted).toBe(false);
    expect(await auditActions(t.db)).toContain("CUSTOMER_UNBLACKLISTED");
  });

  it("works for a customer with no profile yet, and refuses non-customers", async () => {
    const { admin } = await world();
    const fresh = await createUser(t.db);
    await setBlacklist(t.db, u(admin), fresh.id, { blacklisted: true, reason: "Fraudulent chargeback" });
    expect(await t.db.customerProfile.count({ where: { userId: fresh.id, isBlacklisted: true } })).toBe(1);
    expect(await fail(setBlacklist(t.db, u(admin), admin.id, { blacklisted: true, reason: "not a customer" }))).toMatchObject({ status: 404 });
  });
});

describe("drivers", () => {
  it("assigns a driver, sets the trip to ASSIGNED, and refuses a double-booked driver", async () => {
    const { admin, customer, vehicle } = await world();
    const driver = await createDriver(t.db);
    const v2 = await createVehicle(t.db);
    const first = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "CONFIRMED", serviceType: "WITH_DRIVER" });
    const clash = await insertBooking(t.db, { customerId: customer.id, vehicleId: v2.id, status: "CONFIRMED", serviceType: "WITH_DRIVER" });

    await assignDriver(t.db, u(admin), first.id, driver.id);
    expect(await t.db.booking.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({ driverId: driver.id, tripStatus: "ASSIGNED" });
    expect(await fail(assignDriver(t.db, u(admin), clash.id, driver.id))).toMatchObject({ code: "DRIVER_BUSY" });

    await assignDriver(t.db, u(admin), first.id, null);
    expect(await t.db.booking.findUniqueOrThrow({ where: { id: first.id } })).toMatchObject({ driverId: null, tripStatus: null });
    await assignDriver(t.db, u(admin), clash.id, driver.id); // free again
  });

  it("only with-driver, open bookings; only active drivers; staff only", async () => {
    const { admin, customer, vehicle } = await world();
    const driver = await createDriver(t.db);
    const self = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "CONFIRMED" });
    expect(await fail(assignDriver(t.db, u(admin), self.id, driver.id))).toMatchObject({ code: "NOT_A_DRIVER_BOOKING" });

    const wd = await insertBooking(t.db, { customerId: customer.id, vehicleId: (await createVehicle(t.db)).id, status: "CONFIRMED", serviceType: "WITH_DRIVER" });
    await t.db.driverProfile.update({ where: { userId: driver.id }, data: { status: "INACTIVE" } });
    expect(await fail(assignDriver(t.db, u(admin), wd.id, driver.id))).toMatchObject({ code: "DRIVER_UNAVAILABLE" });
    expect(await fail(assignDriver(t.db, u(customer), wd.id, null))).toMatchObject({ status: 403 });

    const done = await insertBooking(t.db, { customerId: customer.id, vehicleId: (await createVehicle(t.db)).id, status: "COMPLETED", serviceType: "WITH_DRIVER", start: new Date("2026-11-01T00:00:00Z"), end: new Date("2026-11-02T00:00:00Z") });
    expect(await fail(assignDriver(t.db, u(admin), done.id, null))).toMatchObject({ code: "BOOKING_CLOSED" });
  });

  it("trip status advances strictly in order, and drives the driver's availability", async () => {
    const { customer, vehicle } = await world();
    const driver = await createDriver(t.db);
    const other = await createDriver(t.db);
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "CONFIRMED", serviceType: "WITH_DRIVER", driverId: driver.id });
    await t.db.booking.update({ where: { id: b.id }, data: { tripStatus: "ASSIGNED" } });

    expect(await fail(updateTripStatus(t.db, u(driver), b.id, "PICKED_UP"))).toMatchObject({ code: "INVALID_TRIP_STEP" }); // skipped EN_ROUTE
    expect(await fail(updateTripStatus(t.db, u(other), b.id, "EN_ROUTE"))).toMatchObject({ status: 404 });

    await updateTripStatus(t.db, u(driver), b.id, "EN_ROUTE");
    expect((await t.db.driverProfile.findUniqueOrThrow({ where: { userId: driver.id } })).status).toBe("ON_TRIP");
    expect((await updateTripStatus(t.db, u(driver), b.id, "EN_ROUTE")).tripStatus).toBe("EN_ROUTE"); // idempotent
    await updateTripStatus(t.db, u(driver), b.id, "PICKED_UP");
    await updateTripStatus(t.db, u(driver), b.id, "COMPLETED");
    expect((await t.db.driverProfile.findUniqueOrThrow({ where: { userId: driver.id } })).status).toBe("AVAILABLE");
    expect(await fail(updateTripStatus(t.db, u(driver), b.id, "EN_ROUTE"))).toMatchObject({ code: "INVALID_TRIP_STEP" }); // can't go backwards
  });
});

describe("expenses", () => {
  const receipt = (userId: string, size = 100_000) => {
    const key = buildObjectKey("EXPENSE_RECEIPT", { userId, contentType: "image/webp", now: NOW });
    storage.simulateUpload(key, size);
    return key;
  };

  it("a driver logs fuel for their own trip, with receipt; the vehicle comes from the booking; dated in Dili", async () => {
    const { customer, vehicle } = await world();
    const driver = await createDriver(t.db);
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "ONGOING", serviceType: "WITH_DRIVER", driverId: driver.id });

    const e = await recordExpense({ db: t.db, storage }, u(driver), { category: "FUEL", amount: "22.50", bookingId: b.id, receiptKey: receipt(driver.id) }, NOW);
    expect(e).toMatchObject({ amount: "22.5", category: "FUEL" });
    const row = await t.db.operationalExpense.findUniqueOrThrow({ where: { id: e.id } });
    expect(row).toMatchObject({ vehicleId: vehicle.id, bookingId: b.id, recordedById: driver.id, currency: "USD" });
    expect(row.expenseDate.toISOString().slice(0, 10)).toBe("2026-12-07");
  });

  it("drivers can't log against other people's trips, use staff-only categories, or send bad receipts/amounts", async () => {
    const { customer, vehicle } = await world();
    const driver = await createDriver(t.db);
    const other = await createDriver(t.db);
    const mine = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "ONGOING", serviceType: "WITH_DRIVER", driverId: driver.id });
    const run = (body: Parameters<typeof recordExpense>[2], who = driver) => fail(recordExpense({ db: t.db, storage }, u(who), body, NOW));

    expect(await run({ category: "FUEL", amount: "10", bookingId: mine.id }, other)).toMatchObject({ status: 404 });
    expect(await run({ category: "DRIVER_COMMISSION", amount: "10", bookingId: mine.id })).toMatchObject({ status: 403 });
    expect(await run({ category: "FUEL", amount: "10" })).toMatchObject({ code: "TRIP_REQUIRED" });
    expect(await run({ category: "FUEL", amount: "0", bookingId: mine.id })).toMatchObject({ code: "INVALID_AMOUNT" });
    expect(await run({ category: "FUEL", amount: "10", bookingId: mine.id, receiptKey: receipt(other.id) })).toMatchObject({ status: 400 }); // someone else's receipt
    const ghost = buildObjectKey("EXPENSE_RECEIPT", { userId: driver.id, contentType: "image/webp", now: NOW });
    expect(await run({ category: "FUEL", amount: "10", bookingId: mine.id, receiptKey: ghost })).toMatchObject({ code: "UPLOAD_MISSING" });
    expect(await t.db.operationalExpense.count()).toBe(0);
  });

  it("customers can't log expenses; staff can log fleet-level ones", async () => {
    const { admin, customer, vehicle } = await world();
    expect(await fail(recordExpense({ db: t.db, storage }, u(customer), { category: "FUEL", amount: "5", vehicleId: vehicle.id }, NOW))).toMatchObject({ status: 403 });
    const e = await recordExpense({ db: t.db, storage }, u(admin), { category: "INSURANCE", amount: "300", vehicleId: vehicle.id }, NOW);
    expect(e.category).toBe("INSURANCE");
  });
});
