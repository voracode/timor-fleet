import type { Role } from "@/generated/prisma/client";
import { parseDiliLocal } from "@/lib/datetime/dili";
import type { AuthUser } from "../auth/session";
import type { Db } from "../db";
import { buildObjectKey } from "../storage/keys";
import type { FakeObjectStorage } from "../storage/s3";

/** Fixed clock for deterministic tests. 10:00 Dili on Mon 7 Dec 2026. */
export const NOW = parseDiliLocal("2026-12-07T10:00");
/** A standard 2-day rental: Thu 10 Dec 09:00 → Sat 12 Dec 09:00 (Dili). */
export const START = parseDiliLocal("2026-12-10T09:00");
export const END = parseDiliLocal("2026-12-12T09:00");

let seq = 0;
const next = () => ++seq;

export async function createUser(db: Db, o: { role?: Role; email?: string; phone?: string; name?: string } = {}) {
  const n = next();
  return db.user.create({
    data: {
      name: o.name ?? `Test User ${n}`,
      email: o.email ?? `user${n}@example.test`,
      phone: o.phone ?? `+6707700${String(n).padStart(4, "0")}`,
      passwordHash: "not-a-real-hash",
      role: o.role ?? "CUSTOMER",
    },
  });
}

export const asAuthUser = (u: { id: string; name: string; email: string; role: Role; preferredLocale: AuthUser["preferredLocale"] }): AuthUser => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  preferredLocale: u.preferredLocale,
});

export async function createVehicle(
  db: Db,
  o: Partial<{ plateNumber: string; brand: string; model: string; basePricePerDay: string; depositAmount: string; bufferHours: number; status: "ACTIVE" | "IN_MAINTENANCE" | "RETIRED"; category: "ECONOMY" | "SUV" | "LUXURY" | "VAN" | "PICKUP" }> = {},
) {
  const n = next();
  return db.vehicle.create({
    data: {
      plateNumber: o.plateNumber ?? `TL-TEST-${String(n).padStart(3, "0")}`,
      brand: o.brand ?? "Daihatsu",
      model: o.model ?? "Terrios",
      year: 2019,
      category: o.category ?? "SUV",
      transmission: "MANUAL",
      seatCapacity: 7,
      basePricePerDay: o.basePricePerDay ?? "40.00",
      overtimePricePerHour: "5.00",
      depositAmount: o.depositAmount ?? "200.00",
      bufferHours: o.bufferHours ?? 2,
      currentOdometer: 10000,
      stnkExpiry: new Date("2027-06-30T00:00:00Z"),
      insuranceExpiry: new Date("2027-06-30T00:00:00Z"),
      descriptionI18n: { en: "Test vehicle", pt: "Veículo de teste" },
      termsI18n: { en: "Test terms" },
      status: o.status ?? "ACTIVE",
    },
  });
}

/** A customer with uploaded + (optionally) verified KYC documents. */
export async function createCustomerWithKyc(
  db: Db,
  storage: FakeObjectStorage,
  o: { verified?: boolean; blacklisted?: boolean; nikHash?: string; email?: string; phone?: string } = {},
) {
  const user = await createUser(db, { role: "CUSTOMER", email: o.email, phone: o.phone });
  const idKey = buildObjectKey("KYC_ID", { userId: user.id, contentType: "image/webp", now: NOW });
  const licKey = buildObjectKey("KYC_LICENSE", { userId: user.id, contentType: "image/webp", now: NOW });
  storage.simulateUpload(idKey);
  storage.simulateUpload(licKey);
  await db.customerProfile.create({
    data: {
      userId: user.id,
      nikHash: o.nikHash ?? `hash-${user.id}`,
      ktpObjectKey: idKey,
      simObjectKey: licKey,
      isVerified: o.verified ?? true,
      isBlacklisted: o.blacklisted ?? false,
      blacklistReason: o.blacklisted ? "test blacklist" : null,
    },
  });
  return user;
}

export async function createDriver(db: Db) {
  const user = await createUser(db, { role: "DRIVER" });
  await db.driverProfile.create({ data: { userId: user.id, simNumber: `SIM-${user.id.slice(0, 6)}`, simExpiry: new Date("2028-01-01T00:00:00Z") } });
  return user;
}

let codeSeq = 0;
/** Insert a booking directly in any state (bypasses the service layer) for state-machine tests. */
export async function insertBooking(
  db: Db,
  o: {
    customerId: string;
    vehicleId: string;
    status?: "PENDING_PAYMENT" | "WAITING_VERIFICATION" | "CONFIRMED" | "ONGOING" | "COMPLETED" | "CANCELLED" | "EXPIRED";
    driverId?: string;
    serviceType?: "SELF_DRIVE" | "WITH_DRIVER";
    start?: Date;
    end?: Date;
    total?: string;
    deposit?: string;
    lockExpiresAt?: Date | null;
  },
) {
  const start = o.start ?? START;
  const end = o.end ?? END;
  return db.booking.create({
    data: {
      bookingCode: `TF-2612-T${String(++codeSeq).padStart(5, "0").replace(/0/g, "A").replace(/1/g, "B")}`.slice(0, 14),
      customerId: o.customerId,
      vehicleId: o.vehicleId,
      driverId: o.driverId,
      serviceType: o.serviceType ?? "SELF_DRIVE",
      startTime: start,
      endTime: end,
      effectiveEndTime: new Date(end.getTime() + 2 * 3_600_000),
      baseAmount: o.total ?? "80.00",
      depositAmount: o.deposit ?? "200.00",
      totalAmount: o.total ?? "80.00",
      status: o.status ?? "PENDING_PAYMENT",
      lockExpiresAt: o.lockExpiresAt === undefined && (o.status ?? "PENDING_PAYMENT") === "PENDING_PAYMENT" ? new Date(NOW.getTime() + 15 * 60_000) : (o.lockExpiresAt ?? null),
    },
  });
}

export async function insertPayment(
  db: Db,
  o: { bookingId: string; type?: "FULL_PAYMENT" | "DEPOSIT"; amount: string; status?: "PAID" | "PENDING" | "PENDING_VERIFICATION"; method?: "STRIPE" | "BANK_TRANSFER" | "CASH" },
) {
  return db.payment.create({
    data: {
      bookingId: o.bookingId,
      idempotencyKey: `test:${Math.random().toString(36).slice(2)}`,
      type: o.type ?? "FULL_PAYMENT",
      method: o.method ?? "CASH",
      amount: o.amount,
      status: o.status ?? "PAID",
      paidAt: (o.status ?? "PAID") === "PAID" ? NOW : null,
    },
  });
}

export const auditActions = async (db: Db, entityId?: string) =>
  (await db.auditLog.findMany({ where: entityId ? { entityId } : {}, orderBy: { createdAt: "asc" } })).map((a) => a.action);
