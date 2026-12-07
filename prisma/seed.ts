/**
 * Seeds the sample vehicle catalog. Idempotent: re-running updates the same rows (matched by plate).
 *   npm run db:seed
 */
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { RENTAL_TERMS, VEHICLES } from "./seed-data/vehicles";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL is not set");

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });

const dateOnly = (key: string) => new Date(`${key}T00:00:00.000Z`); // @db.Date → 00:00Z

async function main() {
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
    console.log(`✓ ${v.brand} ${v.model} (${v.plateNumber})`);
  }
  console.log(`Seeded ${VEHICLES.length} vehicles.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
