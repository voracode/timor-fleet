import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // `prisma generate` does not connect, so a placeholder keeps CI/postinstall working
    // before a real DATABASE_URL exists. migrate/seed/studio need the real one.
    url: process.env.DATABASE_URL ?? "postgresql://placeholder:placeholder@localhost:5432/timor_fleet",
  },
});
