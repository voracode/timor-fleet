import { Prisma, type ServiceType, type VehicleCategory } from "@/generated/prisma/client";
import { computeEffectiveEnd, diliDateKey } from "@/lib/datetime/dili";
import { localized } from "@/lib/i18n/localized";
import type { Locale } from "@/i18n/routing";
import type { DbClient } from "../db";
import { calculateQuote } from "./pricing";

/** Statuses that occupy a vehicle. MUST match the WHERE clause of bookings_no_vehicle_overlap. */
export const ACTIVE_BOOKING_STATUSES = ["PENDING_PAYMENT", "WAITING_VERIFICATION", "CONFIRMED", "ONGOING"] as const;

/**
 * Ids of vehicles free for [start, end + buffer):
 *  - vehicle is ACTIVE (not in maintenance / retired),
 *  - no active booking whose [start_time, effective_end_time) overlaps the requested window — the
 *    window is extended by THIS vehicle's buffer_hours exactly like the DB constraint will do on insert,
 *    so a vehicle that passes here cannot fail the constraint later except through a race,
 *  - no scheduled / in-progress maintenance touching the requested Dili calendar days.
 * Expired-but-unswept checkout holds (PENDING_PAYMENT past lock_expires_at) are treated as free.
 */
export async function findAvailableVehicleIds(
  db: DbClient,
  p: { start: Date; end: Date; category?: VehicleCategory; vehicleId?: string; now?: Date },
): Promise<string[]> {
  const now = p.now ?? new Date();
  const startDay = diliDateKey(p.start);
  const endDay = diliDateKey(p.end);

  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT v.id
    FROM vehicles v
    WHERE v.status = 'ACTIVE'
      ${p.category ? Prisma.sql`AND v.category = ${p.category}::vehicle_category` : Prisma.empty}
      ${p.vehicleId ? Prisma.sql`AND v.id = ${p.vehicleId}::uuid` : Prisma.empty}
      AND NOT EXISTS (
        SELECT 1 FROM bookings b
        WHERE b.vehicle_id = v.id
          AND b.status IN ('PENDING_PAYMENT','WAITING_VERIFICATION','CONFIRMED','ONGOING')
          AND NOT (b.status = 'PENDING_PAYMENT' AND b.lock_expires_at IS NOT NULL AND b.lock_expires_at <= ${now}::timestamptz)
          AND tstzrange(b.start_time, b.effective_end_time, '[)')
              && tstzrange(${p.start}::timestamptz, ${p.end}::timestamptz + make_interval(hours => v.buffer_hours), '[)')
      )
      AND NOT EXISTS (
        SELECT 1 FROM vehicle_maintenances m
        WHERE m.vehicle_id = v.id
          AND m.status IN ('SCHEDULED','IN_PROGRESS')
          AND (
            m.scheduled_date BETWEEN ${startDay}::date AND ${endDay}::date
            OR (m.status = 'IN_PROGRESS' AND m.scheduled_date <= ${endDay}::date)
          )
      )
  `);
  return rows.map((r) => r.id);
}

export type CatalogVehicle = {
  id: string;
  brand: string;
  model: string;
  year: number;
  category: VehicleCategory;
  transmission: "MANUAL" | "AUTOMATIC";
  seatCapacity: number;
  description: string;
  terms: string;
  images: unknown;
  bufferHours: number;
  /** When the vehicle would be free again for the next customer if booked for this window. */
  effectiveEndTime: string;
  quote: ReturnType<typeof calculateQuote>;
};

export async function searchAvailableVehicles(
  db: DbClient,
  p: {
    start: Date;
    end: Date;
    serviceType: ServiceType;
    category?: VehicleCategory;
    locale: Locale;
    now?: Date;
  },
): Promise<CatalogVehicle[]> {
  const ids = await findAvailableVehicleIds(db, p);
  if (ids.length === 0) return [];

  const vehicles = await db.vehicle.findMany({
    where: { id: { in: ids } },
    orderBy: [{ basePricePerDay: "asc" }, { brand: "asc" }, { model: "asc" }],
  });

  return vehicles.map((v) => ({
    id: v.id,
    brand: v.brand,
    model: v.model,
    year: v.year,
    category: v.category,
    transmission: v.transmission,
    seatCapacity: v.seatCapacity,
    description: localized(v.descriptionI18n, p.locale),
    terms: localized(v.termsI18n, p.locale),
    images: v.imagesJson,
    bufferHours: v.bufferHours,
    effectiveEndTime: computeEffectiveEnd(p.end, v.bufferHours).toISOString(),
    quote: calculateQuote(v, p.start, p.end),
  }));
}
