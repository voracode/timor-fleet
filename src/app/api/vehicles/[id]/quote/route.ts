import { z } from "zod";
import { locales } from "@/i18n/routing";
import { computeEffectiveEnd } from "@/lib/datetime/dili";
import { localized } from "@/lib/i18n/localized";
import { getContainer } from "@/server/container";
import { Errors, handle, ok, parseQuery } from "@/server/http";
import { findAvailableVehicleIds } from "@/server/services/availability";
import { calculateQuote } from "@/server/services/pricing";
import { parseRentalWindow } from "@/server/services/window";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const query = z.object({
  start: z.string().min(10).max(40),
  end: z.string().min(10).max(40),
  locale: z.enum(locales).default("en"),
});

/** GET /api/vehicles/:id/quote — vehicle detail + transparent price breakdown + policy + availability. Public. */
export const GET = handle<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw Errors.notFound("Vehicle not found");
  const c = getContainer();
  const q = parseQuery(req, query);
  const { start, end } = parseRentalWindow(q.start, q.end);

  const v = await c.db.vehicle.findUnique({ where: { id } });
  if (!v || v.status === "RETIRED") throw Errors.notFound("Vehicle not found");

  const available = (await findAvailableVehicleIds(c.db, { start, end, vehicleId: id })).length === 1;

  return ok(
    {
      vehicle: {
        id: v.id,
        brand: v.brand,
        model: v.model,
        year: v.year,
        category: v.category,
        transmission: v.transmission,
        seatCapacity: v.seatCapacity,
        description: localized(v.descriptionI18n, q.locale),
        terms: localized(v.termsI18n, q.locale),
        images: v.imagesJson,
      },
      available,
      effectiveEndTime: computeEffectiveEnd(end, v.bufferHours).toISOString(),
      quote: calculateQuote(v, start, end),
    },
    { headers: { "cache-control": "no-store" } },
  );
});
