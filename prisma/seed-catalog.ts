import type { PrismaClient } from "../src/generated/prisma/client";
import { RENTAL_TERMS, VEHICLES } from "./seed-data/vehicles";

const dateOnly = (key: string) => new Date(`${key}T00:00:00.000Z`); // @db.Date → 00:00Z

/** Idempotent upsert of the sample vehicle catalog (matched by plate number). Returns the number of vehicles. */
export async function seedCatalog(prisma: PrismaClient, log: (msg: string) => void = () => undefined): Promise<number> {
  for (const v of VEHICLES) {
    const data = {
      brand: v.brand,
      model: v.model,
      year: v.year,
      category: v.category,
      transmission: v.transmission,
      seatCapacity: v.seatCapacity,
      currency: "USD",
      basePricePerDay: v.basePricePerDay,
      overtimePricePerHour: v.overtimePricePerHour,
      depositAmount: v.depositAmount,
      bufferHours: v.bufferHours,
      currentOdometer: v.currentOdometer,
      stnkExpiry: dateOnly(v.stnkExpiry),
      insuranceExpiry: dateOnly(v.insuranceExpiry),
      descriptionI18n: v.description,
      termsI18n: RENTAL_TERMS,
      imagesJson: v.images,
    } as const;

    await prisma.vehicle.upsert({
      where: { plateNumber: v.plateNumber },
      create: { plateNumber: v.plateNumber, ...data },
      update: data,
    });
    log(`✓ ${v.brand} ${v.model} (${v.plateNumber})`);
  }
  return VEHICLES.length;
}
