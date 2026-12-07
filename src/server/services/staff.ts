/** Staff and driver write operations behind the back-office UI. */
import { z } from "zod";
import type { ExpenseCategory } from "@/generated/prisma/client";
import { diliDateKey, dateOnlyFromKey } from "@/lib/datetime/dili";
import { fromCents, toCents } from "@/lib/money";
import { isStaff } from "../actor";
import { writeAudit } from "../audit";
import { toActor, type AuthUser } from "../auth/session";
import type { Db } from "../db";
import { Errors } from "../http";
import { parseObjectKey } from "../storage/keys";
import type { ObjectStorage } from "../storage/s3";
import { assertUploaded } from "./uploads";

const staffOnly = (user: AuthUser) => {
  if (!isStaff(toActor(user))) throw Errors.forbidden();
};

// ───────────────────────── customers: KYC review & blacklist ─────────────────────────

export const kycReviewInput = z.object({ approve: z.boolean(), note: z.string().trim().max(500).optional() });

/**
 * Admin reviews the uploaded ID + licence. Approval is required before a self-drive rental can start.
 * Rejection removes the stored document keys so the customer must upload again.
 */
export async function reviewKyc(db: Db, staff: AuthUser, customerId: string, input: z.infer<typeof kycReviewInput>, ip?: string | null) {
  staffOnly(staff);
  return db.$transaction(async (tx) => {
    const p = await tx.customerProfile.findUnique({ where: { userId: customerId } });
    if (!p || !p.ktpObjectKey || !p.simObjectKey) throw Errors.conflict("NO_KYC_SUBMITTED", "This customer has not submitted documents");
    if (input.approve && p.isBlacklisted) throw Errors.conflict("CUSTOMER_BLACKLISTED", "A blacklisted customer cannot be verified");

    await tx.customerProfile.update({
      where: { userId: customerId },
      data: input.approve ? { isVerified: true } : { isVerified: false, ktpObjectKey: null, simObjectKey: null },
    });
    await writeAudit(tx, {
      actor: toActor(staff),
      action: input.approve ? "KYC_VERIFIED" : "KYC_REJECTED",
      entityType: "customer_profile",
      entityId: customerId,
      oldValues: { isVerified: p.isVerified },
      newValues: { isVerified: input.approve, ...(input.note ? { note: input.note } : {}) },
      ip,
    });
    return { customerId, isVerified: input.approve };
  });
}

export const blacklistInput = z
  .object({ blacklisted: z.boolean(), reason: z.string().trim().min(5).max(500).optional() })
  .refine((v) => !v.blacklisted || v.reason, { message: "A reason is required to blacklist a customer", path: ["reason"] });

/** Flag (or clear) a problematic renter. Matches future bookings/KYC by ID hash and phone. Always audited. */
export async function setBlacklist(db: Db, staff: AuthUser, customerId: string, input: z.infer<typeof blacklistInput>, ip?: string | null) {
  staffOnly(staff);
  return db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: customerId }, select: { id: true, role: true } });
    if (!user || user.role !== "CUSTOMER") throw Errors.notFound("Customer not found");
    const before = await tx.customerProfile.findUnique({ where: { userId: customerId } });

    await tx.customerProfile.upsert({
      where: { userId: customerId },
      create: { userId: customerId, isBlacklisted: input.blacklisted, blacklistReason: input.blacklisted ? input.reason : null },
      update: { isBlacklisted: input.blacklisted, blacklistReason: input.blacklisted ? input.reason : null },
    });
    await writeAudit(tx, {
      actor: toActor(staff),
      action: input.blacklisted ? "CUSTOMER_BLACKLISTED" : "CUSTOMER_UNBLACKLISTED",
      entityType: "customer_profile",
      entityId: customerId,
      oldValues: { isBlacklisted: before?.isBlacklisted ?? false, reason: before?.blacklistReason ?? null },
      newValues: { isBlacklisted: input.blacklisted, ...(input.reason ? { reason: input.reason } : {}) },
      ip,
    });
    return { customerId, isBlacklisted: input.blacklisted };
  });
}

// ───────────────────────── drivers ─────────────────────────

export const assignDriverInput = z.object({ driverId: z.string().uuid().nullable() });

/** Assign (or clear) the driver of a WITH_DRIVER booking, refusing a driver who is already out on an overlapping booking. */
export async function assignDriver(db: Db, staff: AuthUser, bookingId: string, driverId: string | null, ip?: string | null) {
  staffOnly(staff);
  return db.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({ where: { id: bookingId } });
    if (!booking) throw Errors.notFound("Booking not found");
    if (booking.serviceType !== "WITH_DRIVER") throw Errors.conflict("NOT_A_DRIVER_BOOKING", "Only with-driver bookings take a driver");
    if (["COMPLETED", "CANCELLED", "EXPIRED"].includes(booking.status)) throw Errors.conflict("BOOKING_CLOSED", "This booking is closed");

    if (driverId) {
      const profile = await tx.driverProfile.findUnique({ where: { userId: driverId } });
      if (!profile || profile.status === "INACTIVE") throw Errors.unprocessable("DRIVER_UNAVAILABLE", "This driver cannot take trips");
      const clash = await tx.booking.findFirst({
        where: {
          driverId,
          id: { not: bookingId },
          status: { in: ["PENDING_PAYMENT", "WAITING_VERIFICATION", "CONFIRMED", "ONGOING"] },
          startTime: { lt: booking.effectiveEndTime },
          effectiveEndTime: { gt: booking.startTime },
        },
        select: { bookingCode: true },
      });
      if (clash) throw Errors.conflict("DRIVER_BUSY", `The driver is already assigned to ${clash.bookingCode} at that time`);
    }

    await tx.booking.update({ where: { id: bookingId }, data: { driverId, tripStatus: driverId ? "ASSIGNED" : null } });
    await writeAudit(tx, {
      actor: toActor(staff),
      action: "DRIVER_ASSIGNED",
      entityType: "booking",
      entityId: bookingId,
      oldValues: { driverId: booking.driverId },
      newValues: { driverId },
      ip,
    });
    return { bookingId, driverId };
  });
}

const TRIP_ORDER = ["ASSIGNED", "EN_ROUTE", "PICKED_UP", "COMPLETED"] as const;
export const tripStatusInput = z.object({ to: z.enum(["EN_ROUTE", "PICKED_UP", "COMPLETED"]) });

/** The driver's trip progress: En Route → Picked Up → Completed, strictly in order. */
export async function updateTripStatus(db: Db, user: AuthUser, bookingId: string, to: (typeof TRIP_ORDER)[number], ip?: string | null) {
  const booking = await db.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw Errors.notFound("Booking not found");
  const assigned = user.role === "DRIVER" && booking.driverId === user.id;
  if (!assigned && !isStaff(toActor(user))) throw Errors.notFound("Booking not found");
  if (booking.serviceType !== "WITH_DRIVER" || !booking.driverId) throw Errors.conflict("NOT_A_DRIVER_BOOKING", "This booking has no driver trip");
  if (!["CONFIRMED", "ONGOING", "COMPLETED"].includes(booking.status)) throw Errors.conflict("BOOKING_NOT_ACTIVE", "This booking is not active");

  const from = booking.tripStatus ?? "ASSIGNED";
  if (from === to) return { bookingId, tripStatus: to };
  if (TRIP_ORDER.indexOf(to) !== TRIP_ORDER.indexOf(from) + 1) {
    throw Errors.conflict("INVALID_TRIP_STEP", `The trip is ${from}; the next step is ${TRIP_ORDER[TRIP_ORDER.indexOf(from) + 1] ?? "none"}`);
  }

  await db.$transaction(async (tx) => {
    const res = await tx.booking.updateMany({ where: { id: bookingId, tripStatus: booking.tripStatus }, data: { tripStatus: to } });
    if (res.count !== 1) throw Errors.conflict("CONCURRENT_MODIFICATION", "The trip changed, please reload");
    await tx.driverProfile.update({ where: { userId: booking.driverId! }, data: { status: to === "COMPLETED" ? "AVAILABLE" : "ON_TRIP" } });
    await writeAudit(tx, { actor: toActor(user), action: "TRIP_STATUS_CHANGED", entityType: "booking", entityId: bookingId, oldValues: { tripStatus: from }, newValues: { tripStatus: to }, ip });
  });
  return { bookingId, tripStatus: to };
}

// ───────────────────────── expenses ─────────────────────────

const DRIVER_CATEGORIES = ["FUEL", "TOLL", "PARKING", "CLEANING", "OTHER"] as const;

export const expenseInput = z.object({
  category: z.enum(["FUEL", "TOLL", "PARKING", "MAINTENANCE", "CLEANING", "DRIVER_ALLOWANCE", "DRIVER_COMMISSION", "INSURANCE", "TAX_REGISTRATION", "OTHER"]),
  /** Decimal USD, max 2 places. */
  amount: z.string().regex(/^\d{1,5}(\.\d{1,2})?$/, "Use a USD amount like 12.50"),
  bookingId: z.string().uuid().optional(),
  vehicleId: z.string().uuid().optional(),
  receiptKey: z.string().max(255).optional(),
});

/** Log an operating expense (fuel, toll, …) with an optional receipt. Drivers may only log against their own trips. */
export async function recordExpense(deps: { db: Db; storage: ObjectStorage }, user: AuthUser, input: z.infer<typeof expenseInput>, now = new Date()) {
  const staff = isStaff(toActor(user));
  if (!staff && user.role !== "DRIVER") throw Errors.forbidden();
  if (!staff && !DRIVER_CATEGORIES.includes(input.category as (typeof DRIVER_CATEGORIES)[number])) {
    throw Errors.forbidden("Drivers can only log fuel, toll, parking, cleaning or other expenses");
  }
  const cents = toCents(input.amount);
  if (cents <= 0) throw Errors.unprocessable("INVALID_AMOUNT", "The amount must be greater than zero");

  let vehicleId = input.vehicleId;
  if (input.bookingId) {
    const b = await deps.db.booking.findUnique({ where: { id: input.bookingId }, select: { driverId: true, vehicleId: true } });
    if (!b || (!staff && b.driverId !== user.id)) throw Errors.notFound("Booking not found");
    vehicleId = b.vehicleId;
  } else if (!staff && !vehicleId) {
    throw Errors.unprocessable("TRIP_REQUIRED", "Choose the trip this expense belongs to");
  }

  if (input.receiptKey) {
    const p = parseObjectKey(input.receiptKey);
    if (!p || p.root !== "expenses" || p.userId !== user.id) throw Errors.badRequest("Invalid receipt key");
    await assertUploaded(deps.storage, input.receiptKey, "EXPENSE_RECEIPT");
  }

  const expense = await deps.db.operationalExpense.create({
    data: {
      vehicleId,
      bookingId: input.bookingId,
      category: input.category as ExpenseCategory,
      amount: fromCents(cents),
      receiptObjectKey: input.receiptKey,
      recordedById: user.id,
      expenseDate: dateOnlyFromKey(diliDateKey(now)),
    },
  });
  return { id: expense.id, amount: expense.amount.toString(), category: expense.category };
}
