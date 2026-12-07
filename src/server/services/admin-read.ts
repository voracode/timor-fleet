/**
 * Read models for the back-office UI (server components call these directly). Everything that depends on
 * "today", "this month" or a calendar day is computed in Asia/Dili.
 */
import type { BookingStatus, Prisma } from "@/generated/prisma/client";
import { dateOnlyFromKey, daysUntilDateOnly, diliDateKey, startOfDiliDay, startOfNextDiliDay } from "@/lib/datetime/dili";
import { fromCents, sumCents, toCents } from "@/lib/money";
import type { Db } from "../db";
import { ACTIVE_BOOKING_STATUSES } from "./availability";

const dec = (v: { toString(): string } | null | undefined) => toCents(v?.toString() ?? "0");

// ───────────────────────── overview ─────────────────────────

export async function dashboardSummary(db: Db, now: Date = new Date()) {
  const dayStart = startOfDiliDay(now);
  const dayEnd = startOfNextDiliDay(now);
  const monthKey = diliDateKey(now).slice(0, 7);
  const { start: monthStart, end: monthEnd } = monthRange(monthKey);

  const bookingSelect = {
    id: true,
    bookingCode: true,
    status: true,
    serviceType: true,
    startTime: true,
    endTime: true,
    customer: { select: { name: true, phone: true } },
    vehicle: { select: { brand: true, model: true, plateNumber: true } },
    driver: { select: { user: { select: { name: true } } } },
  } satisfies Prisma.BookingSelect;

  const [pickups, returns, activeRentals, pendingPayments, pendingKyc, revenueToday, revenueMonth, vehicles, maintenance] = await Promise.all([
    db.booking.findMany({ where: { status: "CONFIRMED", startTime: { lt: dayEnd } }, orderBy: { startTime: "asc" }, select: bookingSelect }),
    db.booking.findMany({ where: { status: "ONGOING", endTime: { lt: dayEnd } }, orderBy: { endTime: "asc" }, select: bookingSelect }),
    db.booking.count({ where: { status: "ONGOING" } }),
    db.payment.findMany({
      where: { status: "PENDING_VERIFICATION" },
      orderBy: { createdAt: "asc" },
      select: { id: true, amount: true, bookingId: true, createdAt: true, booking: { select: { bookingCode: true, customer: { select: { name: true } } } } },
    }),
    db.customerProfile.count({ where: { isVerified: false, isBlacklisted: false, ktpObjectKey: { not: null }, simObjectKey: { not: null } } }),
    netRevenue(db, dayStart, dayEnd),
    netRevenue(db, monthStart, monthEnd),
    db.vehicle.findMany({ where: { status: { not: "RETIRED" } }, select: { id: true, brand: true, model: true, plateNumber: true, stnkExpiry: true, insuranceExpiry: true } }),
    db.vehicleMaintenance.findMany({
      where: { status: { in: ["SCHEDULED", "IN_PROGRESS"] } },
      orderBy: { scheduledDate: "asc" },
      select: { id: true, type: true, scheduledDate: true, status: true, vehicle: { select: { brand: true, model: true, plateNumber: true } } },
    }),
  ]);

  // Pickups: today's, plus any earlier ones still waiting (overdue). Returns: due today or already overdue.
  const alerts = vehicles.flatMap((v) => {
    const out: Array<{ vehicleId: string; label: string; kind: "STNK" | "INSURANCE"; daysLeft: number }> = [];
    const label = `${v.brand} ${v.model} (${v.plateNumber})`;
    const stnk = daysUntilDateOnly(v.stnkExpiry, now);
    const ins = daysUntilDateOnly(v.insuranceExpiry, now);
    if (stnk <= 30) out.push({ vehicleId: v.id, label, kind: "STNK", daysLeft: stnk });
    if (ins <= 30) out.push({ vehicleId: v.id, label, kind: "INSURANCE", daysLeft: ins });
    return out;
  });

  return {
    pickups: pickups.map((b) => ({ ...b, overdue: b.startTime < dayStart })),
    returns: returns.map((b) => ({ ...b, overdue: b.endTime < now })),
    activeRentals,
    pendingPayments,
    pendingKycCount: pendingKyc,
    revenueToday,
    revenueMonth,
    documentAlerts: alerts.sort((a, b) => a.daysLeft - b.daysLeft),
    maintenanceDue: maintenance
      .map((m) => ({ ...m, daysUntil: daysUntilDateOnly(m.scheduledDate, now) }))
      .filter((m) => m.daysUntil <= 7),
  };
}

/** Rental revenue received in [from, to): paid rental + overtime payments, minus refunds. Deposits are not revenue. */
async function netRevenue(db: Db, from: Date, to: Date): Promise<string> {
  const rows = await db.payment.groupBy({
    by: ["type"],
    where: { status: "PAID", paidAt: { gte: from, lt: to } },
    _sum: { amount: true },
  });
  const get = (t: string) => dec(rows.find((r) => r.type === t)?._sum.amount);
  return fromCents(get("FULL_PAYMENT") + get("DOWN_PAYMENT") + get("OVERTIME") + get("EXTENSION") - get("REFUND"));
}

// ───────────────────────── bookings ─────────────────────────

export type BookingFilter = { status?: BookingStatus; q?: string; take?: number };

export async function listBookingsAdmin(db: Db, f: BookingFilter = {}) {
  const q = f.q?.trim();
  const where: Prisma.BookingWhereInput = {
    ...(f.status ? { status: f.status } : {}),
    ...(q
      ? {
          OR: [
            { bookingCode: { contains: q, mode: "insensitive" } },
            { customer: { name: { contains: q, mode: "insensitive" } } },
            { customer: { email: { contains: q, mode: "insensitive" } } },
            { customer: { phone: { contains: q } } },
            { vehicle: { plateNumber: { contains: q, mode: "insensitive" } } },
            { vehicle: { model: { contains: q, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  return db.booking.findMany({
    where,
    orderBy: { startTime: "desc" },
    take: f.take ?? 60,
    select: {
      id: true,
      bookingCode: true,
      status: true,
      serviceType: true,
      startTime: true,
      endTime: true,
      totalAmount: true,
      customer: { select: { name: true, phone: true } },
      vehicle: { select: { brand: true, model: true, plateNumber: true } },
      driver: { select: { user: { select: { name: true } } } },
      payments: { where: { status: "PENDING_VERIFICATION" }, select: { id: true } },
    },
  });
}

export async function getBookingAdmin(db: Db, id: string) {
  const booking = await db.booking.findUnique({
    where: { id },
    include: {
      vehicle: true,
      customer: { select: { id: true, name: true, email: true, phone: true, preferredLocale: true, customerProfile: true } },
      driver: { select: { userId: true, status: true, user: { select: { name: true, phone: true } } } },
      payments: { orderBy: { createdAt: "asc" } },
      handovers: { orderBy: { recordedAt: "asc" }, include: { recordedBy: { select: { name: true } } } },
    },
  });
  if (!booking) return null;
  const audit = await db.auditLog.findMany({
    where: { entityType: "booking", entityId: id },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: { id: true, action: true, createdAt: true, oldValues: true, newValues: true, actor: { select: { name: true, role: true } } },
  });
  const drivers = booking.serviceType === "WITH_DRIVER"
    ? await db.driverProfile.findMany({ where: { status: { not: "INACTIVE" } }, select: { userId: true, status: true, user: { select: { name: true } } } })
    : [];
  return { booking, audit, drivers };
}

// ───────────────────────── fleet timeline ─────────────────────────

export async function timelineData(db: Db, windowStart: Date, days: number) {
  const windowEnd = new Date(windowStart.getTime() + days * 86_400_000);
  const startKey = diliDateKey(windowStart);
  const endKey = diliDateKey(new Date(windowEnd.getTime() - 1));

  const [vehicles, bookings, maintenance] = await Promise.all([
    db.vehicle.findMany({ where: { status: { not: "RETIRED" } }, orderBy: [{ category: "asc" }, { brand: "asc" }, { model: "asc" }], select: { id: true, brand: true, model: true, plateNumber: true, category: true, status: true } }),
    db.booking.findMany({
      where: { status: { in: [...ACTIVE_BOOKING_STATUSES, "COMPLETED"] }, startTime: { lt: windowEnd }, effectiveEndTime: { gt: windowStart } },
      select: { id: true, bookingCode: true, status: true, vehicleId: true, startTime: true, endTime: true, effectiveEndTime: true, serviceType: true, customer: { select: { name: true } }, driver: { select: { user: { select: { name: true } } } } },
    }),
    db.vehicleMaintenance.findMany({
      where: { status: { in: ["SCHEDULED", "IN_PROGRESS"] }, scheduledDate: { gte: dateOnlyFromKey(startKey), lte: dateOnlyFromKey(endKey) } },
      select: { id: true, vehicleId: true, type: true, scheduledDate: true, status: true },
    }),
  ]);
  return { windowStart, windowEnd, vehicles, bookings, maintenance };
}

// ───────────────────────── fleet ─────────────────────────

export async function fleetOverview(db: Db, now: Date = new Date()) {
  const vehicles = await db.vehicle.findMany({
    orderBy: [{ status: "asc" }, { brand: "asc" }, { model: "asc" }],
    include: {
      bookings: {
        where: { status: { in: ["CONFIRMED", "ONGOING"] }, effectiveEndTime: { gt: now } },
        orderBy: { startTime: "asc" },
        take: 1,
        select: { bookingCode: true, status: true, startTime: true, endTime: true },
      },
      maintenances: { where: { status: { in: ["SCHEDULED", "IN_PROGRESS"] } }, orderBy: { scheduledDate: "asc" }, take: 1 },
    },
  });
  return vehicles.map((v) => ({
    ...v,
    daysToStnk: daysUntilDateOnly(v.stnkExpiry, now),
    daysToInsurance: daysUntilDateOnly(v.insuranceExpiry, now),
    daysToMaintenance: v.maintenances[0] ? daysUntilDateOnly(v.maintenances[0].scheduledDate, now) : null,
  }));
}

// ───────────────────────── customers ─────────────────────────

export type CustomerFilter = { filter?: "pending" | "blacklisted" | "all"; q?: string };

export async function listCustomersAdmin(db: Db, f: CustomerFilter = {}) {
  const q = f.q?.trim();
  return db.user.findMany({
    where: {
      role: "CUSTOMER",
      ...(f.filter === "pending" ? { customerProfile: { is: { isVerified: false, isBlacklisted: false, ktpObjectKey: { not: null } } } } : {}),
      ...(f.filter === "blacklisted" ? { customerProfile: { is: { isBlacklisted: true } } } : {}),
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 60,
    select: { id: true, name: true, email: true, phone: true, createdAt: true, customerProfile: true, _count: { select: { bookings: true } } },
  });
}

// ───────────────────────── owner report ─────────────────────────

/** [start, end) of a Dili calendar month given "yyyy-MM". */
export function monthRange(monthKey: string): { start: Date; end: Date } {
  const [y, m] = monthKey.split("-").map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { start: startOfDiliDay(new Date(`${monthKey}-01T12:00:00+09:00`)), end: startOfDiliDay(new Date(`${next}-01T12:00:00+09:00`)) };
}

export async function ownerReport(db: Db, monthKey: string) {
  const { start, end } = monthRange(monthKey);
  const startDate = dateOnlyFromKey(`${monthKey}-01`);
  const endDate = dateOnlyFromKey(diliDateKey(new Date(end.getTime() - 1)));

  const [payments, expenses, maintenance, byVehiclePay, byVehicleExp] = await Promise.all([
    db.payment.groupBy({ by: ["type", "method"], where: { status: "PAID", paidAt: { gte: start, lt: end } }, _sum: { amount: true }, _count: true }),
    db.operationalExpense.groupBy({ by: ["category"], where: { expenseDate: { gte: startDate, lte: endDate } }, _sum: { amount: true } }),
    db.vehicleMaintenance.aggregate({ where: { status: "COMPLETED", completedDate: { gte: startDate, lte: endDate } }, _sum: { cost: true } }),
    db.payment.findMany({ where: { status: "PAID", paidAt: { gte: start, lt: end }, type: { in: ["FULL_PAYMENT", "DOWN_PAYMENT", "OVERTIME", "EXTENSION", "REFUND"] } }, select: { type: true, amount: true, booking: { select: { vehicle: { select: { id: true, brand: true, model: true, plateNumber: true } } } } } }),
    db.operationalExpense.findMany({ where: { expenseDate: { gte: startDate, lte: endDate }, vehicleId: { not: null } }, select: { amount: true, vehicleId: true } }),
  ]);

  const typeTotals = new Map<string, number>();
  const methodTotals = new Map<string, number>();
  for (const p of payments) {
    const c = dec(p._sum.amount);
    typeTotals.set(p.type, (typeTotals.get(p.type) ?? 0) + c);
    if (p.type !== "DEPOSIT" && p.type !== "REFUND") methodTotals.set(p.method, (methodTotals.get(p.method) ?? 0) + c);
  }
  const t = (k: string) => typeTotals.get(k) ?? 0;
  const revenue = t("FULL_PAYMENT") + t("DOWN_PAYMENT") + t("OVERTIME") + t("EXTENSION") - t("REFUND");
  const expenseTotals = expenses.map((e) => ({ category: e.category, amount: dec(e._sum.amount) })).sort((a, b) => b.amount - a.amount);
  const operating = sumCents(expenseTotals.map((e) => e.amount));
  const maintenanceCost = dec(maintenance._sum.cost);

  const perVehicle = new Map<string, { label: string; revenue: number; expenses: number }>();
  for (const p of byVehiclePay) {
    const v = p.booking.vehicle;
    const row = perVehicle.get(v.id) ?? { label: `${v.brand} ${v.model} (${v.plateNumber})`, revenue: 0, expenses: 0 };
    row.revenue += (p.type === "REFUND" ? -1 : 1) * dec(p.amount);
    perVehicle.set(v.id, row);
  }
  const vehicleNames = await db.vehicle.findMany({ where: { id: { in: byVehicleExp.map((e) => e.vehicleId!).filter(Boolean) } }, select: { id: true, brand: true, model: true, plateNumber: true } });
  for (const e of byVehicleExp) {
    const v = vehicleNames.find((x) => x.id === e.vehicleId);
    if (!v) continue;
    const row = perVehicle.get(v.id) ?? { label: `${v.brand} ${v.model} (${v.plateNumber})`, revenue: 0, expenses: 0 };
    row.expenses += dec(e.amount);
    perVehicle.set(v.id, row);
  }

  return {
    month: monthKey,
    revenueByType: ["FULL_PAYMENT", "DOWN_PAYMENT", "OVERTIME", "EXTENSION", "DEPOSIT", "REFUND"].map((type) => ({ type, amount: fromCents(t(type)) })).filter((r) => toCents(r.amount) !== 0),
    revenueByMethod: [...methodTotals].map(([method, c]) => ({ method, amount: fromCents(c) })),
    expensesByCategory: expenseTotals.map((e) => ({ category: e.category, amount: fromCents(e.amount) })),
    totals: {
      revenue: fromCents(revenue),
      depositsCollected: fromCents(t("DEPOSIT")),
      operatingExpenses: fromCents(operating),
      maintenance: fromCents(maintenanceCost),
      net: fromCents(revenue - operating - maintenanceCost),
    },
    perVehicle: [...perVehicle.values()]
      .map((r) => ({ label: r.label, revenue: fromCents(r.revenue), expenses: fromCents(r.expenses), net: fromCents(r.revenue - r.expenses) }))
      .sort((a, b) => toCents(b.net) - toCents(a.net)),
  };
}

// ───────────────────────── driver ─────────────────────────

export async function driverTrips(db: Db, driverId: string, now: Date = new Date()) {
  const monthKey = diliDateKey(now).slice(0, 7);
  const { start: monthStart, end: monthEnd } = monthRange(monthKey);

  const [profile, trips, done, expenses] = await Promise.all([
    db.driverProfile.findUnique({ where: { userId: driverId }, select: { dailyAllowance: true, commissionRate: true, status: true } }),
    db.booking.findMany({
      where: { driverId, status: { in: ["CONFIRMED", "ONGOING"] } },
      orderBy: { startTime: "asc" },
      select: {
        id: true, bookingCode: true, status: true, tripStatus: true, startTime: true, endTime: true,
        customer: { select: { name: true, phone: true } },
        vehicle: { select: { brand: true, model: true, plateNumber: true } },
      },
    }),
    db.booking.findMany({
      where: { driverId, tripStatus: "COMPLETED", endTime: { gte: monthStart, lt: monthEnd } },
      select: { baseAmount: true, startTime: true },
    }),
    db.operationalExpense.findMany({
      where: { recordedById: driverId, createdAt: { gte: monthStart, lt: monthEnd } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, category: true, amount: true, expenseDate: true, receiptObjectKey: true },
    }),
  ]);

  const rate = Number(profile?.commissionRate?.toString() ?? "0");
  const commission = done.reduce((s, b) => s + Math.round(dec(b.baseAmount) * rate), 0);
  const workedDays = new Set(done.map((b) => diliDateKey(b.startTime))).size;
  const allowance = workedDays * dec(profile?.dailyAllowance);

  return {
    profile,
    trips,
    month: monthKey,
    summary: {
      completedTrips: done.length,
      workedDays,
      commission: fromCents(commission),
      allowance: fromCents(allowance),
      total: fromCents(commission + allowance),
      expensesLogged: fromCents(sumCents(expenses.map((e) => dec(e.amount)))),
    },
    expenses,
  };
}
