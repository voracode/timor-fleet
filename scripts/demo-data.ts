/**
 * DEVELOPMENT demo data: staff/driver/customer accounts and bookings in every state, so the dashboards,
 * timeline and customer pages have something real to show. Dates are relative to "now". Never run in production.
 */
import sharp from "sharp";
import { hashPassword } from "../src/server/auth/password";
import type { Db } from "../src/server/db";
import { generateBookingCode } from "../src/server/services/booking";
import { buildObjectKey } from "../src/server/storage/keys";
import type { LocalDiskStorage } from "../src/server/storage/local";

export const DEMO_PASSWORD = "TimorFleet#2026";
export const DEMO_ACCOUNTS = [
  ["owner@timorfleet.test", "OWNER"],
  ["admin@timorfleet.test", "ADMIN"],
  ["driver@timorfleet.test", "DRIVER"],
  ["maria@timorfleet.test", "CUSTOMER (KYC verified)"],
  ["joao@timorfleet.test", "CUSTOMER (KYC waiting for review)"],
] as const;

const H = 3_600_000;

async function docImage(label: string, sub: string): Promise<Uint8Array> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="560"><rect width="900" height="560" rx="28" fill="#f1f5f9"/><rect x="24" y="24" width="852" height="512" rx="20" fill="none" stroke="#94a3b8" stroke-width="3" stroke-dasharray="14 10"/><text x="450" y="250" font-family="Arial" font-size="54" font-weight="700" fill="#0f172a" text-anchor="middle">${label}</text><text x="450" y="310" font-family="Arial" font-size="28" fill="#475569" text-anchor="middle">${sub}</text><text x="450" y="500" font-family="Arial" font-size="22" fill="#a61c3c" text-anchor="middle">DEMO DOCUMENT - not a real ID</text></svg>`;
  return new Uint8Array(await sharp(Buffer.from(svg)).webp({ quality: 80 }).toBuffer());
}

export async function seedDemo(db: Db, storage: LocalDiskStorage): Promise<void> {
  const now = Date.now();
  const at = (offsetH: number) => new Date(now + offsetH * H);
  const passwordHash = await hashPassword(DEMO_PASSWORD);

  const mkUser = (name: string, email: string, role: "OWNER" | "ADMIN" | "DRIVER" | "CUSTOMER", phone: string, locale: "en" | "tet" | "pt" | "id" = "en") =>
    db.user.create({ data: { name, email, phone, passwordHash, role, preferredLocale: locale } });

  await mkUser("Olivia Owner", "owner@timorfleet.test", "OWNER", "+67077000001");
  const admin = await mkUser("Ana Admin", "admin@timorfleet.test", "ADMIN", "+67077000002", "tet");
  const driver = await mkUser("Domingos Driver", "driver@timorfleet.test", "DRIVER", "+67077000003", "tet");
  const maria = await mkUser("Maria Soares", "maria@timorfleet.test", "CUSTOMER", "+67077123456", "pt");
  const joao = await mkUser("João Pereira", "joao@timorfleet.test", "CUSTOMER", "+67077654321", "en");

  await db.driverProfile.create({ data: { userId: driver.id, simNumber: "SIM-DEMO-001", simExpiry: new Date("2028-03-01T00:00:00Z"), dailyAllowance: "15.00", commissionRate: "0.1000" } });

  // KYC documents (placeholder images) so the review screen has something to show.
  for (const [u, verified, name] of [[maria, true, "Maria Soares"], [joao, false, "João Pereira"]] as const) {
    const idKey = buildObjectKey("KYC_ID", { userId: u.id, contentType: "image/webp" });
    const licKey = buildObjectKey("KYC_LICENSE", { userId: u.id, contentType: "image/webp" });
    await storage.write(idKey, await docImage("ID CARD", name));
    await storage.write(licKey, await docImage("DRIVER LICENCE", name));
    await db.customerProfile.create({ data: { userId: u.id, nikHash: `demo-${u.id}`, ktpObjectKey: idKey, simObjectKey: licKey, isVerified: verified } });
  }

  const v = async (plate: string) => db.vehicle.findUniqueOrThrow({ where: { plateNumber: plate } });
  const yaris = await v("TL-SAMPLE-01");
  const mazda2 = await v("TL-SAMPLE-02");
  const cx5 = await v("TL-SAMPLE-03");
  const terrios = await v("TL-SAMPLE-04");
  const pajero = await v("TL-SAMPLE-05");
  const hilux = await v("TL-SAMPLE-06");
  const hiace = await v("TL-SAMPLE-07");
  const cclass = await v("TL-SAMPLE-08");

  type Pay = { type: "FULL_PAYMENT" | "DEPOSIT"; method: "CASH" | "BANK_TRANSFER" | "STRIPE"; status?: "PAID" | "PENDING_VERIFICATION"; proofKey?: string };
  let n = 0;
  async function booking(o: {
    vehicle: { id: string; bufferHours: number; basePricePerDay: { toString(): string }; depositAmount: { toString(): string } };
    customer: { id: string };
    status: "PENDING_PAYMENT" | "WAITING_VERIFICATION" | "CONFIRMED" | "ONGOING" | "COMPLETED" | "CANCELLED";
    startH: number;
    endH: number;
    serviceType?: "SELF_DRIVE" | "WITH_DRIVER";
    driverId?: string;
    tripStatus?: "ASSIGNED" | "EN_ROUTE" | "PICKED_UP" | "COMPLETED";
    pays?: Pay[];
    handover?: Array<"CHECK_OUT" | "CHECK_IN">;
    holdMin?: number;
  }) {
    const days = Math.max(1, Math.ceil((o.endH - o.startH) / 24));
    const total = (Number(o.vehicle.basePricePerDay.toString()) * days).toFixed(2);
    const b = await db.booking.create({
      data: {
        bookingCode: generateBookingCode(new Date(now + ++n)),
        customerId: o.customer.id,
        vehicleId: o.vehicle.id,
        driverId: o.driverId,
        serviceType: o.serviceType ?? "SELF_DRIVE",
        startTime: at(o.startH),
        endTime: at(o.endH),
        effectiveEndTime: at(o.endH + o.vehicle.bufferHours),
        baseAmount: total,
        depositAmount: o.vehicle.depositAmount.toString(),
        totalAmount: total,
        status: o.status,
        tripStatus: o.tripStatus,
        lockExpiresAt: o.holdMin ? new Date(now + o.holdMin * 60_000) : null,
      },
    });
    for (const p of o.pays ?? []) {
      await db.payment.create({
        data: {
          bookingId: b.id,
          idempotencyKey: `demo:${b.id}:${p.type}:${p.method}`,
          type: p.type,
          method: p.method,
          amount: p.type === "FULL_PAYMENT" ? total : o.vehicle.depositAmount.toString(),
          status: p.status ?? "PAID",
          paidAt: (p.status ?? "PAID") === "PAID" ? new Date(now - 2 * H) : null,
          proofObjectKey: p.proofKey,
        },
      });
    }
    for (const type of o.handover ?? []) {
      await db.handover.create({
        data: { bookingId: b.id, vehicleId: o.vehicle.id, type, odometer: 40_000 + n * 100 + (type === "CHECK_IN" ? 180 : 0), fuelLevel: type === "CHECK_OUT" ? "FULL" : "THREE_QUARTERS", checklistJson: { stnk: true, spareTire: true, jack: true, firstAidKit: true }, recordedById: admin.id, recordedAt: at(type === "CHECK_OUT" ? o.startH : o.endH) },
      });
    }
    return b;
  }

  await booking({ vehicle: terrios, customer: maria, status: "ONGOING", startH: -26, endH: 22, pays: [{ type: "FULL_PAYMENT", method: "BANK_TRANSFER" }, { type: "DEPOSIT", method: "CASH" }], handover: ["CHECK_OUT"] });
  await booking({ vehicle: cx5, customer: maria, status: "CONFIRMED", startH: 40, endH: 88, pays: [{ type: "FULL_PAYMENT", method: "BANK_TRANSFER" }] });

  const proofKey = buildObjectKey("PAYMENT_PROOF", { userId: joao.id, bookingId: "00000000-0000-4000-8000-000000000000", contentType: "image/webp" });
  const waiting = await booking({ vehicle: pajero, customer: joao, status: "WAITING_VERIFICATION", startH: 70, endH: 118, pays: [{ type: "FULL_PAYMENT", method: "BANK_TRANSFER", status: "PENDING_VERIFICATION" }] });
  const realProofKey = proofKey.replace("00000000-0000-4000-8000-000000000000", waiting.id);
  await storage.write(realProofKey, await docImage("TRANSFER RECEIPT", `Booking ${waiting.bookingCode}`));
  await db.payment.updateMany({ where: { bookingId: waiting.id }, data: { proofObjectKey: realProofKey } });

  await booking({ vehicle: hilux, customer: maria, status: "CONFIRMED", startH: 20, endH: 44, serviceType: "WITH_DRIVER", driverId: driver.id, tripStatus: "ASSIGNED", pays: [{ type: "FULL_PAYMENT", method: "CASH" }] });
  await booking({ vehicle: cclass, customer: joao, status: "ONGOING", startH: -3, endH: 21, serviceType: "WITH_DRIVER", driverId: driver.id, tripStatus: "PICKED_UP", pays: [{ type: "FULL_PAYMENT", method: "CASH" }, { type: "DEPOSIT", method: "CASH" }], handover: ["CHECK_OUT"] });
  await booking({ vehicle: hiace, customer: joao, status: "PENDING_PAYMENT", startH: 120, endH: 144, serviceType: "WITH_DRIVER", holdMin: 12 });
  await booking({ vehicle: yaris, customer: maria, status: "COMPLETED", startH: -9 * 24, endH: -7 * 24, pays: [{ type: "FULL_PAYMENT", method: "CASH" }, { type: "DEPOSIT", method: "CASH" }], handover: ["CHECK_OUT", "CHECK_IN"] });
  await booking({ vehicle: mazda2, customer: joao, status: "CANCELLED", startH: 72, endH: 96 });

  // Fleet alerts for the dashboard.
  await db.vehicle.update({ where: { id: mazda2.id }, data: { stnkExpiry: new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 12)) } });
  await db.vehicle.update({ where: { id: yaris.id }, data: { insuranceExpiry: new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 25)) } });
  await db.vehicleMaintenance.create({ data: { vehicleId: hiace.id, type: "ROUTINE_SERVICE", scheduledDate: new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate() + 4)), status: "SCHEDULED" } });

  // A few driver expenses for the owner reports.
  const exp = [["FUEL", "22.50"], ["TOLL", "3.00"], ["FUEL", "18.00"]] as const;
  for (const [category, amount] of exp) {
    await db.operationalExpense.create({ data: { vehicleId: cclass.id, category, amount, recordedById: driver.id, expenseDate: new Date(Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), new Date(now).getUTCDate())) } });
  }
}
