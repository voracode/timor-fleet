import { authed } from "@/server/api";
import { needStorage } from "@/server/container";
import { created, handle, readJson } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";
import { expenseInput, recordExpense } from "@/server/services/staff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/expenses — log fuel / toll / parking … with an optional receipt. Drivers (own trips) and staff. */
export const POST = handle(async (req) => {
  const { c, user } = await authed(req, ["ADMIN", "OWNER", "DRIVER"]);
  await enforceRateLimit(c.kv, `expense:${user.id}`, 60, 3600);
  const body = await readJson(req, expenseInput);
  return created(await recordExpense({ db: c.db, storage: needStorage(c) }, user, body));
});
