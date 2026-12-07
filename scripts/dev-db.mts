/**
 * Local development database â€” no Docker needed.
 *
 *   npm run dev:db
 *
 * Runs a real PostgreSQL engine (PGlite, with btree_gist) persisted in ./.devdb and serves it on
 * 127.0.0.1:45433, applies any new migrations, seeds the vehicle catalog and (first run only) demo accounts and
 * bookings. Keep it running in one terminal and `npm run dev` in another. Delete ./.devdb to start fresh.
 * Refuses to run when NODE_ENV=production.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { btree_gist } from "@electric-sql/pglite/contrib/btree_gist";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { seedCatalog } from "../prisma/seed-catalog";
import { createDb } from "../src/server/db";
import { LocalDiskStorage } from "../src/server/storage/local";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, seedDemo } from "./demo-data";

if (process.env.NODE_ENV === "production") throw new Error("dev-db must not run in production");

const root = path.resolve(import.meta.dirname, "..");
const dataDir = path.join(root, ".devdb");
// Not the usual 5433: some Windows machines refuse it (EACCES) and Docker Desktop grabs nearby ports.
// Override with DEV_DB_PORT (and update DATABASE_URL to match).
const PORT = Number(process.env.DEV_DB_PORT ?? 45433);

const pg = new PGlite(dataDir, { extensions: { btree_gist } });
await pg.waitReady;

// Apply migrations that haven't been applied yet (tracked in a private table).
await pg.exec(`CREATE TABLE IF NOT EXISTS _dev_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
const applied = new Set((await pg.query<{ name: string }>(`SELECT name FROM _dev_migrations`)).rows.map((r) => r.name));
const migrationsDir = path.join(root, "prisma", "migrations");
for (const name of readdirSync(migrationsDir).filter((d) => statSync(path.join(migrationsDir, d)).isDirectory()).sort()) {
  if (applied.has(name)) continue;
  console.log(`applying migration ${name}`);
  await pg.exec(readFileSync(path.join(migrationsDir, name, "migration.sql"), "utf8"));
  await pg.query(`INSERT INTO _dev_migrations(name) VALUES ($1)`, [name]);
}

const server = new PGLiteSocketServer({ db: pg, port: PORT, host: "127.0.0.1", maxConnections: 16 });
await server.start();
const url = `postgresql://postgres@127.0.0.1:${PORT}/postgres`;

const db = createDb(url, { max: 4 });
if ((await db.vehicle.count()) === 0) console.log(`seeded ${await seedCatalog(db)} vehicles`);
if ((await db.user.count()) === 0) {
  const storage = new LocalDiskStorage(path.join(root, ".dev-storage"), "http://localhost:3000", "unused");
  await seedDemo(db, storage);
  console.log("created demo accounts and bookings");
}
await db.$disconnect();

console.log(`
  Dev database ready:  ${url}

  Add to .env:         DATABASE_URL="${url}"

  Demo logins (password: ${DEMO_PASSWORD})
${DEMO_ACCOUNTS.map(([email, role]) => `    ${email.padEnd(26)} ${role}`).join("\n")}

  Press Ctrl+C to stop. Data is kept in .devdb/
`);

const shutdown = async () => {
  await server.stop();
  await pg.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
