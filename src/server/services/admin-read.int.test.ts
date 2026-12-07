import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addDays, addHours } from "date-fns";
import { parseDiliLocal } from "@/lib/datetime/dili";
import { FakeObjectStorage } from "../storage/s3";
import { NOW, createCustomerWithKyc, createDriver, createUser, createVehicle, insertBooking, insertPayment } from "../testing/factories";
import { startTestDatabase, type TestDatabase } from "../testing/test-db";
import { dashboardSummary, driverTrips, fleetOverview, getBookingAdmin, listBookingsAdmin, listCustomersAdmin, monthRange, ownerReport, timelineData } from "./admin-read";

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

// NOW = Mon 7 Dec 2026 10:00 Dili. Today (Dili) = [Dec 7 00:00, Dec 8 00:00).
const today = (h: number) => parseDiliLocal(`2026-12-07T${String(h).padStart(2, "0")}:00`);

describe("dashboardSummary", () => {
  it("lists today's pickups and overdue returns, counts pending work, and computes net revenue", async () => {
    const customer = await createCustomerWithKyc(t.db, storage);
    const [v1, v2, v3] = [await createVehicle(t.db), await createVehicle(t.db), await createVehicle(t.db)];

    const pickup = await insertBooking(t.db, { customerId: customer.id, vehicleId: v1.id, status: "CONFIRMED", start: today(14), end: addHours(today(14), 48) });
    const lateReturn = await insertBooking(t.db, { customerId: customer.id, vehicleId: v2.id, status: "ONGOING", start: addDays(today(9), -2), end: today(8) });
    const future = await insertBooking(t.db, { customerId: customer.id, vehicleId: v3.id, status: "CONFIRMED", start: addDays(today(9), 3), end: addDays(today(9), 5) });

    await insertPayment(t.db, { bookingId: pickup.id, amount: "80.00", status: "PENDING_VERIFICATION", method: "BANK_TRANSFER" });
    await insertPayment(t.db, { bookingId: lateReturn.id, amount: "80.00" }); // paid at NOW (today)
    await insertPayment(t.db, { bookingId: lateReturn.id, type: "DEPOSIT", amount: "200.00" }); // deposit: not revenue
    await t.db.payment.create({ data: { bookingId: lateReturn.id, idempotencyKey: "refund-1", type: "REFUND", method: "CASH", amount: "30.00", status: "PAID", paidAt: NOW } });

    await t.db.customerProfile.update({ where: { userId: customer.id }, data: { isVerified: false } });

    const s = await dashboardSummary(t.db, NOW);
    expect(s.pickups.map((b) => b.id)).toEqual([pickup.id]); // future pickup not listed
    expect(s.returns.map((b) => b.id)).toEqual([lateReturn.id]);
    expect(s.returns[0]).toMatchObject({ overdue: true });
    expect(s.activeRentals).toBe(1);
    expect(s.pendingPayments).toHaveLength(1);
    expect(s.pendingKycCount).toBe(1);
    expect(s.revenueToday).toBe("50.00"); // 80 − 30 refund; the $200 deposit is not revenue
    expect(s.revenueMonth).toBe("50.00");
    void future;
  });

  it("flags documents expiring within 30 days and maintenance due within a week", async () => {
    const soon = await createVehicle(t.db);
    await t.db.vehicle.update({ where: { id: soon.id }, data: { stnkExpiry: new Date("2026-12-20T00:00:00Z") } }); // 13 days
    await t.db.vehicleMaintenance.create({ data: { vehicleId: soon.id, type: "OIL_CHANGE", scheduledDate: new Date("2026-12-09T00:00:00Z"), status: "SCHEDULED" } });
    await createVehicle(t.db); // expiries far away

    const s = await dashboardSummary(t.db, NOW);
    expect(s.documentAlerts).toEqual([expect.objectContaining({ vehicleId: soon.id, kind: "STNK", daysLeft: 13 })]);
    expect(s.maintenanceDue).toHaveLength(1);
    expect(s.maintenanceDue[0]).toMatchObject({ daysUntil: 2, type: "OIL_CHANGE" });
  });
});

describe("bookings list and detail", () => {
  it("filters by status and searches code, customer, plate and model", async () => {
    const maria = await createUser(t.db, { name: "Maria Soares" });
    const v = await createVehicle(t.db, { plateNumber: "TL-ABC-1", model: "Terrios" });
    const w = await createVehicle(t.db, { plateNumber: "TL-XYZ-9", model: "Hilux" });
    const a = await insertBooking(t.db, { customerId: maria.id, vehicleId: v.id, status: "CONFIRMED" });
    await insertBooking(t.db, { customerId: maria.id, vehicleId: w.id, status: "CANCELLED", start: addDays(NOW, 20), end: addDays(NOW, 22) });

    expect(await listBookingsAdmin(t.db, {})).toHaveLength(2);
    expect((await listBookingsAdmin(t.db, { status: "CONFIRMED" })).map((b) => b.id)).toEqual([a.id]);
    expect((await listBookingsAdmin(t.db, { q: "maria" }))).toHaveLength(2);
    expect((await listBookingsAdmin(t.db, { q: "xyz-9" }))).toHaveLength(1);
    expect((await listBookingsAdmin(t.db, { q: "terri" })).map((b) => b.id)).toEqual([a.id]);
    expect((await listBookingsAdmin(t.db, { q: a.bookingCode.toLowerCase() })).map((b) => b.id)).toEqual([a.id]);
    expect(await listBookingsAdmin(t.db, { q: "nobody" })).toEqual([]);
  });

  it("returns the full picture of one booking, with drivers to choose from only for with-driver rentals", async () => {
    const customer = await createCustomerWithKyc(t.db, storage);
    const driver = await createDriver(t.db);
    const v = await createVehicle(t.db);
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: v.id, status: "CONFIRMED", serviceType: "WITH_DRIVER", driverId: driver.id });
    await insertPayment(t.db, { bookingId: b.id, amount: "80.00" });

    const d = await getBookingAdmin(t.db, b.id);
    expect(d?.booking.customer.customerProfile?.isVerified).toBe(true);
    expect(d?.booking.payments).toHaveLength(1);
    expect(d?.booking.driver?.user.name).toBeTruthy();
    expect(d?.drivers).toHaveLength(1);
    expect(await getBookingAdmin(t.db, "00000000-0000-4000-8000-000000000000")).toBeNull();
  });
});

describe("timeline", () => {
  it("returns vehicles, bookings overlapping the window (incl. buffer) and maintenance in it", async () => {
    const customer = await createCustomerWithKyc(t.db, storage);
    const [a, b] = [await createVehicle(t.db), await createVehicle(t.db)];
    const inside = await insertBooking(t.db, { customerId: customer.id, vehicleId: a.id, status: "CONFIRMED", start: today(9), end: addHours(today(9), 30) });
    await insertBooking(t.db, { customerId: customer.id, vehicleId: b.id, status: "CONFIRMED", start: addDays(today(9), 30), end: addDays(today(9), 31) }); // outside window
    await insertBooking(t.db, { customerId: customer.id, vehicleId: b.id, status: "CANCELLED", start: today(9), end: addHours(today(9), 5) }); // cancelled: hidden
    await t.db.vehicleMaintenance.create({ data: { vehicleId: b.id, type: "TIRES", scheduledDate: new Date("2026-12-10T00:00:00Z"), status: "SCHEDULED" } });

    const data = await timelineData(t.db, parseDiliLocal("2026-12-07T00:00"), 14);
    expect(data.vehicles).toHaveLength(2);
    expect(data.bookings.map((x) => x.id)).toEqual([inside.id]);
    expect(data.maintenance).toHaveLength(1);
  });
});

describe("fleet", () => {
  it("shows the next booking, document countdowns and upcoming maintenance per vehicle", async () => {
    const customer = await createCustomerWithKyc(t.db, storage);
    const v = await createVehicle(t.db);
    await t.db.vehicle.update({ where: { id: v.id }, data: { insuranceExpiry: new Date("2026-12-27T00:00:00Z") } });
    const b = await insertBooking(t.db, { customerId: customer.id, vehicleId: v.id, status: "CONFIRMED", start: addDays(NOW, 2), end: addDays(NOW, 4) });
    await t.db.vehicleMaintenance.create({ data: { vehicleId: v.id, type: "ROUTINE_SERVICE", scheduledDate: new Date("2026-12-12T00:00:00Z"), status: "SCHEDULED" } });

    const [row] = await fleetOverview(t.db, NOW);
    expect(row?.bookings[0]?.bookingCode).toBe(b.bookingCode);
    expect(row).toMatchObject({ daysToInsurance: 20, daysToMaintenance: 5 });
  });
});

describe("customers", () => {
  it("filters to KYC awaiting review and to blacklisted", async () => {
    const pending = await createCustomerWithKyc(t.db, storage, { verified: false });
    const verified = await createCustomerWithKyc(t.db, storage, { verified: true });
    const bad = await createCustomerWithKyc(t.db, storage, { blacklisted: true, verified: false });

    expect((await listCustomersAdmin(t.db, { filter: "pending" })).map((c) => c.id)).toEqual([pending.id]);
    expect((await listCustomersAdmin(t.db, { filter: "blacklisted" })).map((c) => c.id)).toEqual([bad.id]);
    expect(await listCustomersAdmin(t.db, { filter: "all" })).toHaveLength(3);
    expect((await listCustomersAdmin(t.db, { q: verified.email })).map((c) => c.id)).toEqual([verified.id]);
  });
});

describe("owner report", () => {
  it("builds revenue, expenses and a monthly P&L in USD, per vehicle", async () => {
    const customer = await createCustomerWithKyc(t.db, storage);
    const driver = await createDriver(t.db);
    const v1 = await createVehicle(t.db, { brand: "Toyota", model: "Hilux" });
    const v2 = await createVehicle(t.db, { brand: "Daihatsu", model: "Terrios" });
    const b1 = await insertBooking(t.db, { customerId: customer.id, vehicleId: v1.id, status: "COMPLETED" });
    const b2 = await insertBooking(t.db, { customerId: customer.id, vehicleId: v2.id, status: "COMPLETED", start: addDays(NOW, 10), end: addDays(NOW, 12) });

    await insertPayment(t.db, { bookingId: b1.id, amount: "100.00", method: "STRIPE" });
    await insertPayment(t.db, { bookingId: b1.id, type: "DEPOSIT", amount: "200.00" });
    await insertPayment(t.db, { bookingId: b2.id, amount: "60.00", method: "CASH" });
    await t.db.payment.create({ data: { bookingId: b2.id, idempotencyKey: "r1", type: "REFUND", method: "CASH", amount: "10.00", status: "PAID", paidAt: NOW } });
    await t.db.payment.create({ data: { bookingId: b2.id, idempotencyKey: "nov", type: "FULL_PAYMENT", method: "CASH", amount: "999.00", status: "PAID", paidAt: new Date("2026-11-15T00:00:00Z") } }); // other month

    const d = new Date("2026-12-07T00:00:00Z");
    await t.db.operationalExpense.create({ data: { vehicleId: v1.id, category: "FUEL", amount: "40.00", recordedById: driver.id, expenseDate: d } });
    await t.db.operationalExpense.create({ data: { vehicleId: v1.id, category: "TOLL", amount: "5.00", recordedById: driver.id, expenseDate: d } });
    await t.db.vehicleMaintenance.create({ data: { vehicleId: v2.id, type: "REPAIR", scheduledDate: d, completedDate: d, cost: "25.00", status: "COMPLETED" } });

    const r = await ownerReport(t.db, "2026-12");
    expect(r.totals).toEqual({ revenue: "150.00", depositsCollected: "200.00", operatingExpenses: "45.00", maintenance: "25.00", net: "80.00" });
    expect(r.revenueByType).toEqual(expect.arrayContaining([{ type: "FULL_PAYMENT", amount: "160.00" }, { type: "REFUND", amount: "10.00" }, { type: "DEPOSIT", amount: "200.00" }]));
    expect(r.revenueByMethod).toEqual(expect.arrayContaining([{ method: "STRIPE", amount: "100.00" }, { method: "CASH", amount: "60.00" }]));
    expect(r.expensesByCategory[0]).toEqual({ category: "FUEL", amount: "40.00" });
    expect(r.perVehicle.find((p) => p.label.includes("Hilux"))).toMatchObject({ revenue: "100.00", expenses: "45.00", net: "55.00" });
    expect(r.perVehicle.find((p) => p.label.includes("Terrios"))).toMatchObject({ revenue: "50.00", net: "50.00" });

    expect((await ownerReport(t.db, "2026-11")).totals.revenue).toBe("999.00");
  });

  it("monthRange uses Dili month boundaries", () => {
    const { start, end } = monthRange("2026-12");
    expect(start.toISOString()).toBe("2026-11-30T15:00:00.000Z"); // 00:00 on 1 Dec in Dili
    expect(end.toISOString()).toBe("2026-12-31T15:00:00.000Z");
    expect(monthRange("2026-02").end.toISOString()).toBe("2026-02-28T15:00:00.000Z"); // 00:00 on 1 Mar in Dili
    expect(monthRange("2026-12").end.getTime() - monthRange("2026-12").start.getTime()).toBe(31 * 86_400_000);
  });
});

describe("driverTrips", () => {
  it("lists open trips and computes this month's commission, allowance and expenses", async () => {
    const customer = await createCustomerWithKyc(t.db, storage);
    const driver = await createDriver(t.db);
    await t.db.driverProfile.update({ where: { userId: driver.id }, data: { dailyAllowance: "15.00", commissionRate: "0.1000" } });
    const [v1, v2, v3] = [await createVehicle(t.db), await createVehicle(t.db), await createVehicle(t.db)];

    await insertBooking(t.db, { customerId: customer.id, vehicleId: v1.id, status: "CONFIRMED", serviceType: "WITH_DRIVER", driverId: driver.id, start: addDays(NOW, 1), end: addDays(NOW, 2) });
    const d1 = await insertBooking(t.db, { customerId: customer.id, vehicleId: v2.id, status: "COMPLETED", serviceType: "WITH_DRIVER", driverId: driver.id, total: "200.00", start: parseDiliLocal("2026-12-02T09:00"), end: parseDiliLocal("2026-12-03T09:00") });
    const d2 = await insertBooking(t.db, { customerId: customer.id, vehicleId: v3.id, status: "COMPLETED", serviceType: "WITH_DRIVER", driverId: driver.id, total: "100.00", start: parseDiliLocal("2026-12-04T09:00"), end: parseDiliLocal("2026-12-05T09:00") });
    await t.db.booking.updateMany({ where: { id: { in: [d1.id, d2.id] } }, data: { tripStatus: "COMPLETED" } });
    await t.db.operationalExpense.create({ data: { vehicleId: v2.id, category: "FUEL", amount: "30.00", recordedById: driver.id, expenseDate: new Date("2026-12-03T00:00:00Z"), createdAt: parseDiliLocal("2026-12-03T12:00") } });

    const r = await driverTrips(t.db, driver.id, NOW);
    expect(r.trips).toHaveLength(1);
    expect(r.summary).toEqual({ completedTrips: 2, workedDays: 2, commission: "30.00", allowance: "30.00", total: "60.00", expensesLogged: "30.00" });
  });
});
