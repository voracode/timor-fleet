import { PrismaPg } from "@prisma/adapter-pg";
import { Prisma, PrismaClient } from "@/generated/prisma/client";

export type Db = PrismaClient;
/** Either the root client or an interactive-transaction client. */
export type DbClient = Db | Prisma.TransactionClient;

export function createDb(connectionString: string, options: { max?: number } = {}): Db {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString, max: options.max }) });
}

/** SQLSTATE of a database error, however Prisma / the driver adapter wrapped it. */
export function pgErrorCode(err: unknown): string | undefined {
  const seen = new Set<unknown>();
  const walk = (e: unknown): string | undefined => {
    if (!e || typeof e !== "object" || seen.has(e)) return undefined;
    seen.add(e);
    const o = e as Record<string, unknown>;
    if (typeof o.code === "string" && /^[0-9A-Z]{5}$/.test(o.code)) return o.code;
    return walk(o.cause) ?? walk(o.meta) ?? walk(o.originalError) ?? walk(o.driverAdapterError);
  };
  return walk(err);
}

/** True when an INSERT/UPDATE hit the bookings_no_vehicle_overlap exclusion constraint (SQLSTATE 23P01). */
export function isOverlapViolation(err: unknown): boolean {
  if (pgErrorCode(err) === "23P01") return true;
  return err instanceof Error && /bookings_no_vehicle_overlap|23P01/.test(`${err.message} ${safeJson(err)}`);
}

/** True for a unique-constraint violation (Prisma P2002 or SQLSTATE 23505), optionally on a given field/constraint. */
export function isUniqueViolation(err: unknown, target?: string): boolean {
  const code = (err as { code?: string } | null)?.code;
  const isUnique = code === "P2002" || pgErrorCode(err) === "23505";
  if (!isUnique) return false;
  if (!target) return true;
  return err instanceof Error && `${err.message} ${safeJson(err)}`.includes(target);
}

function safeJson(v: unknown): string {
  try {
    return JSON.stringify(v, Object.getOwnPropertyNames(v as object));
  } catch {
    return "";
  }
}
