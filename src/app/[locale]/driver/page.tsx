import { CalendarClock, Phone } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ExpenseForm } from "@/components/dashboard/ExpenseForm";
import { TripButton } from "@/components/dashboard/TripButton";
import { Badge, ButtonLink, Card, STATUS_TONE } from "@/components/ui";
import { toLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/datetime/format";
import { formatUSD } from "@/lib/money";
import { vehicleName } from "@/lib/vehicle-name";
import { requireDriver } from "@/server/auth/guards";
import { getContainer } from "@/server/container";
import { driverTrips } from "@/server/services/admin-read";

const NEXT_STEP = { ASSIGNED: "EN_ROUTE", EN_ROUTE: "PICKED_UP", PICKED_UP: "COMPLETED" } as const;

export default async function DriverHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const user = await requireDriver(locale, "/driver");
  const t = await getTranslations("Driver");
  const te = await getTranslations("Enums");

  const d = await driverTrips(getContainer().db, user.id);
  const when = (x: Date) => formatDateTime(x, locale, "dateTime");

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="font-display text-2xl font-extrabold text-navy-900">{t("greeting", { name: user.name.split(" ")[0] ?? user.name })}</h1>
        <p className="text-sm text-muted">{t("title")}</p>
      </div>

      {/* Trips */}
      {d.trips.length === 0 ? (
        <Card className="p-6 text-center text-muted">{t("noTrips")}</Card>
      ) : (
        d.trips.map((trip) => {
          const step = trip.tripStatus ?? "ASSIGNED";
          const next = step in NEXT_STEP ? NEXT_STEP[step as keyof typeof NEXT_STEP] : null;
          return (
            <Card key={trip.id} className="grid gap-4 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">{trip.bookingCode}</p>
                  <h2 className="font-display text-lg font-bold text-navy-900">{vehicleName(trip.vehicle.brand, trip.vehicle.model)}</h2>
                  <p className="text-xs text-muted">{trip.vehicle.plateNumber}</p>
                </div>
                <div className="text-right">
                  <Badge tone={STATUS_TONE[trip.status]}>{te(`bookingStatus.${trip.status}`)}</Badge>
                  <p className="mt-1"><Badge tone="info">{te(`tripStatus.${step}`)}</Badge></p>
                </div>
              </div>

              <div className="grid gap-1 text-sm">
                <p className="flex items-center gap-2"><CalendarClock className="size-4 text-crimson-600" aria-hidden />{t("pickupAt", { time: when(trip.startTime) })}</p>
                <p className="flex items-center gap-2 text-muted"><CalendarClock className="size-4" aria-hidden />{t("returnAt", { time: when(trip.endTime) })}</p>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 p-3 text-sm">
                <div><p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("customer")}</p><p className="font-semibold text-navy-900">{trip.customer.name}</p></div>
                <ButtonLink href={`tel:${trip.customer.phone}` as never} variant="outline" size="sm" prefetch={false}><Phone className="size-4" aria-hidden />{t("call")}</ButtonLink>
              </div>

              {trip.status === "CONFIRMED" && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t("needsCheckOut")}</p>}
              {next ? <TripButton bookingId={trip.id} next={next} /> : <p className="text-center text-sm font-semibold text-emerald-700">{t("tripDone")}</p>}
              <ButtonLink href={`/driver/trips/${trip.id}`} variant="outline" size="sm" className="justify-self-start">{t("nextStep")} →</ButtonLink>
            </Card>
          );
        })
      )}

      {/* This month */}
      <Card className="p-5">
        <h2 className="font-display text-lg font-bold text-navy-900">{t("monthSummary")}</h2>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
          <Stat label={t("completedTrips")} value={String(d.summary.completedTrips)} />
          <Stat label={t("workedDays")} value={String(d.summary.workedDays)} />
          <Stat label={t("commission")} value={formatUSD(d.summary.commission)} />
          <Stat label={t("allowance")} value={formatUSD(d.summary.allowance)} />
          <div className="col-span-2 rounded-xl bg-navy-900 p-4 text-white"><dt className="text-xs uppercase tracking-wide text-slate-300">{t("totalEarned")}</dt><dd className="font-display text-3xl font-extrabold text-gold-500">{formatUSD(d.summary.total)}</dd></div>
          <Stat label={t("expensesLogged")} value={formatUSD(d.summary.expensesLogged)} />
        </dl>
      </Card>

      {/* Expenses */}
      <Card className="p-5">
        <h2 className="mb-4 font-display text-lg font-bold text-navy-900">{t("addExpense")}</h2>
        <ExpenseForm trips={d.trips.map((x) => ({ id: x.id, label: `${x.bookingCode} · ${vehicleName(x.vehicle.brand, x.vehicle.model)}` }))} />
        {d.expenses.length > 0 && (
          <>
            <h3 className="mb-1 mt-6 text-sm font-bold text-navy-900">{t("recentExpenses")}</h3>
            <ul className="divide-y divide-line text-sm">
              {d.expenses.slice(0, 6).map((e) => (
                <li key={e.id} className="flex justify-between py-2"><span>{te(`expenseCategory.${e.category}`)}</span><span className="font-semibold tabular-nums">{formatUSD(e.amount.toString())}</span></li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-slate-50 p-3">
      <dt className="text-xs uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-0.5 text-lg font-bold text-navy-900">{value}</dd>
    </div>
  );
}
