/**
 * Integration-test database: a real PostgreSQL engine (PGlite, with btree_gist) that has ALL project
 * migrations applied, exposed over a local socket so the real Prisma client + pg driver adapter run
 * against it exactly as in production. Tests exercise the actual exclusion constraint, partial unique
 * index, CHECKs and audit trigger — not mocks.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { createDb, type Db } from "../db";

const MIGRATIONS_DIR = path.resolve(import.meta.dirname, "../../../prisma/migrations");

const TABLES = [
  "audit_logs",
  "operational_expenses",
  "vehicle_swaps",
  "booking_extensions",
  "handovers",
  "payments",
  "bookings",
  "vehicle_maintenances",
  "vehicles",
  "driver_profiles",
  "customer_profiles",
  "notification_templates",
  "contact_messages",
  "users",
];

export type TestDatabase = {
  db: Db;
  pg: PGlite;
  url: string;
  /** Empty every table (fast) so each test starts clean. */
  reset(): Promise<void>;
  stop(): Promise<void>;
};

export async function startTestDatabase(): Promise<TestDatabase> {
  const pg = new PGlite({ extensions: { btree_gist } });

  const migrations = readdirSync(MIGRATIONS_DIR)
    .filter((d) => statSync(path.join(MIGRATIONS_DIR, d)).isDirectory())
    .sort();
  for (const m of migrations) await pg.exec(readFileSync(path.join(MIGRATIONS_DIR, m, "migration.sql"), "utf8"));

  // PGlite is single-connection; the server multiplexes. Default is 1, but Prisma's pool opens several.
  const server = new PGLiteSocketServer({ db: pg, port: 0, host: "127.0.0.1", maxConnections: 16 });
  await server.start();
  const url = `postgresql://postgres@${server.getServerConn()}/postgres`;
  const db = createDb(url, { max: 6 });

  return {
    db,
    pg,
    url,
    reset: async () => {
      await pg.exec(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(", ")} RESTART IDENTITY CASCADE`);
    },
    stop: async () => {
      await db.$disconnect();
      await server.stop();
      await pg.close();
    },
  };
}
