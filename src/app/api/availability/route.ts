import { z } from "zod";
import { locales } from "@/i18n/routing";
import { getContainer } from "@/server/container";
import { clientIp, handle, ok, parseQuery } from "@/server/http";
import { enforceRateLimit } from "@/server/ratelimit";
import { searchAvailableVehicles } from "@/server/services/availability";
import { parseRentalWindow } from "@/server/services/window";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const query = z.object({
  /** ISO-8601 with offset, or Asia/Dili wall-clock ("2026-12-10T09:00"). */
  start: z.string().min(10).max(40),
  end: z.string().min(10).max(40),
  serviceType: z.enum(["SELF_DRIVE", "WITH_DRIVER"]).default("SELF_DRIVE"),
  category: z.enum(["ECONOMY", "SUV", "LUXURY", "VAN", "PICKUP"]).optional(),
  locale: z.enum(locales).default("en"),
});

/** GET /api/availability — vehicles free for the window, including each vehicle's post-rental buffer. Public. */
export const GET = handle(async (req) => {
  const c = getContainer();
  const q = parseQuery(req, query);
  await enforceRateLimit(c.kv, `availability:${clientIp(req) ?? "anon"}`, 120, 60);

  const { start, end } = parseRentalWindow(q.start, q.end);
  const vehicles = await searchAvailableVehicles(c.db, {
    start,
    end,
    serviceType: q.serviceType,
    category: q.category,
    locale: q.locale,
  });

  return ok(
    { start: start.toISOString(), end: end.toISOString(), timezone: "Asia/Dili", serviceType: q.serviceType, vehicles },
    { headers: { "cache-control": "no-store" } },
  );
});
