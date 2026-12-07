import { ChevronLeft, ChevronRight } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageTitle } from "@/components/dashboard/ui";
import { ButtonLink, Card, cn } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { addDiliDays, diliDateKey, diliParts, parseDiliLocal, startOfDiliDay } from "@/lib/datetime/dili";
import { formatDateTime } from "@/lib/datetime/format";
import { vehicleName } from "@/lib/vehicle-name";
import { requireStaff } from "@/server/auth/guards";
import { getContainer } from "@/server/container";
import { timelineData } from "@/server/services/admin-read";

const DAYS = 14;
const BAR: Record<string, string> = {
  PENDING_PAYMENT: "bg-amber-400 text-amber-950",
  WAITING_VERIFICATION: "bg-sky-400 text-sky-950",
  CONFIRMED: "bg-emerald-500 text-white",
  ONGOING: "bg-crimson-600 text-white",
  COMPLETED: "bg-slate-400 text-white",
};
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Gantt-style fleet calendar: one row per vehicle, one column per Dili day, bars for rentals (with their buffer) and maintenance. */
export default async function AdminTimelinePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ from?: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await requireStaff(locale, "/admin/timeline");
  const sp = await searchParams;
  const t = await getTranslations("Admin.timeline");
  const te = await getTranslations("Enums");

  const now = new Date();
  let windowStart = startOfDiliDay(now);
  if (sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from)) {
    try {
      windowStart = startOfDiliDay(parseDiliLocal(`${sp.from}T12:00`));
    } catch {
      /* keep today */
    }
  }

  const { windowEnd, vehicles, bookings, maintenance } = await timelineData(getContainer().db, windowStart, DAYS);
  const span = windowEnd.getTime() - windowStart.getTime();
  const pct = (ms: number) => Math.min(100, Math.max(0, ((ms - windowStart.getTime()) / span) * 100));
  const days = Array.from({ length: DAYS }, (_, i) => addDiliDays(windowStart, i));
  const todayKey = diliDateKey(now);
  const nowPct = now >= windowStart && now < windowEnd ? pct(now.getTime()) : null;
  const prev = diliDateKey(addDiliDays(windowStart, -7));
  const next = diliDateKey(addDiliDays(windowStart, 7));
  const rangeLabel = t("range", { start: formatDateTime(windowStart, locale, "date"), end: formatDateTime(addDiliDays(windowEnd, -1), locale, "date") });

  return (
    <>
      <PageTitle
        title={t("title")}
        subtitle={rangeLabel}
        actions={
          <div className="flex gap-2">
            <ButtonLink href={{ pathname: "/admin/timeline", query: { from: prev } }} variant="outline" size="sm"><ChevronLeft className="size-4" aria-hidden />{t("previous")}</ButtonLink>
            <ButtonLink href="/admin/timeline" variant="outline" size="sm">{t("today")}</ButtonLink>
            <ButtonLink href={{ pathname: "/admin/timeline", query: { from: next } }} variant="outline" size="sm">{t("next")}<ChevronRight className="size-4" aria-hidden /></ButtonLink>
          </div>
        }
      />

      <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600" aria-label="Legend">
        {(["PENDING_PAYMENT", "WAITING_VERIFICATION", "CONFIRMED", "ONGOING", "COMPLETED"] as const).map((s) => (
          <li key={s} className="flex items-center gap-1.5"><span className={cn("size-3 rounded", BAR[s]?.split(" ")[0])} />{te(`bookingStatus.${s}`)}</li>
        ))}
        <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-[repeating-linear-gradient(45deg,#cbd5e1_0_4px,#f1f5f9_4px_8px)] ring-1 ring-slate-300" />{t("legendBuffer")}</li>
        <li className="flex items-center gap-1.5"><span className="size-3 rounded bg-slate-700" />{t("legendMaintenance")}</li>
      </ul>

      <Card className="overflow-x-auto">
        <div className="min-w-[980px]">
          {/* Day header */}
          <div className="grid grid-cols-[190px_1fr] border-b border-line bg-slate-50">
            <div className="px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted">&nbsp;</div>
            <div className="grid" style={{ gridTemplateColumns: `repeat(${DAYS}, 1fr)` }}>
              {days.map((d) => {
                const key = diliDateKey(d);
                const p = diliParts(d);
                return (
                  <div key={key} className={cn("border-l border-line px-1 py-2 text-center text-xs", key === todayKey ? "bg-crimson-600/10 font-bold text-crimson-700" : "text-slate-600", (p.weekday === 0 || p.weekday === 6) && "bg-slate-100/70")}>
                    <span className="block">{WEEKDAYS[p.weekday]}</span>
                    <span className="block text-sm font-semibold">{p.day}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {vehicles.length === 0 && <p className="p-6 text-sm text-muted">{t("noVehicles")}</p>}

          {vehicles.map((v) => (
            <div key={v.id} className="grid grid-cols-[190px_1fr] border-b border-line/70 last:border-0">
              <div className="flex flex-col justify-center px-4 py-3">
                <p className="truncate text-sm font-semibold text-navy-900">{vehicleName(v.brand, v.model)}</p>
                <p className="text-xs text-muted">{v.plateNumber}</p>
              </div>
              <div className="relative h-14">
                {/* grid lines */}
                <div className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${DAYS}, 1fr)` }} aria-hidden>
                  {days.map((d) => <div key={diliDateKey(d)} className={cn("border-l border-line/70", diliDateKey(d) === todayKey && "bg-crimson-600/5")} />)}
                </div>

                {bookings.filter((b) => b.vehicleId === v.id).map((b) => {
                  const left = pct(b.startTime.getTime());
                  const mainEnd = pct(b.endTime.getTime());
                  const bufEnd = pct(b.effectiveEndTime.getTime());
                  return (
                    <div key={b.id}>
                      {bufEnd > mainEnd && (
                        <div aria-hidden className="absolute top-2.5 h-9 rounded-r-md bg-[repeating-linear-gradient(45deg,#cbd5e1_0_4px,#f1f5f9_4px_8px)] ring-1 ring-slate-300" style={{ left: `${mainEnd}%`, width: `${bufEnd - mainEnd}%` }} />
                      )}
                      <Link
                        href={`/admin/bookings/${b.id}`}
                        title={`${b.bookingCode} · ${b.customer.name}\n${te(`bookingStatus.${b.status}`)}\n${formatDateTime(b.startTime, locale, "dateTime")} → ${formatDateTime(b.endTime, locale, "dateTime")}${b.driver ? `\n${b.driver.user.name}` : ""}`}
                        className={cn("absolute top-2.5 flex h-9 items-center overflow-hidden rounded-md px-2 text-xs font-semibold shadow-sm ring-1 ring-black/10 hover:brightness-95", BAR[b.status] ?? "bg-slate-400 text-white")}
                        style={{ left: `${left}%`, width: `${Math.max(mainEnd - left, 0.8)}%` }}
                      >
                        <span className="truncate">{b.customer.name}</span>
                      </Link>
                    </div>
                  );
                })}

                {maintenance.filter((m) => m.vehicleId === v.id).map((m) => {
                  const dayStart = startOfDiliDay(parseDiliLocal(`${m.scheduledDate.toISOString().slice(0, 10)}T12:00`));
                  const left = pct(dayStart.getTime());
                  const w = pct(dayStart.getTime() + 86_400_000) - left;
                  return (
                    <div key={m.id} title={te(`maintenanceType.${m.type}`)} className="absolute top-2.5 flex h-9 items-center overflow-hidden rounded-md bg-slate-700 px-2 text-xs font-semibold text-white ring-1 ring-black/10" style={{ left: `${left}%`, width: `${Math.max(w, 1)}%` }}>
                      <span className="truncate">{te(`maintenanceType.${m.type}`)}</span>
                    </div>
                  );
                })}

                {nowPct !== null && <div aria-hidden className="pointer-events-none absolute inset-y-0 w-0.5 bg-crimson-600" style={{ left: `${nowPct}%` }} />}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}
