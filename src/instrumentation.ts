/**
 * Runs once when the Next.js server starts. Forces the process timezone to Asia/Dili so that any
 * accidental use of local time (logs, cron libraries, `new Date().toString()`) agrees with the
 * business timezone. Business logic must still use src/lib/datetime/dili.ts explicitly.
 */
export async function register() {
  process.env.TZ = "Asia/Dili";
}
