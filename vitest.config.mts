import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "prisma/**/*.test.ts"],
    // Integration tests boot a real Postgres engine (PGlite) and apply all migrations.
    testTimeout: 60_000,
    hookTimeout: 120_000,
    // Tests must pass regardless of the developer machine's timezone.
    env: { TZ: "UTC" },
  },
});
