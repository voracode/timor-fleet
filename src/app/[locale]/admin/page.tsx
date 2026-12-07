import { AlertTriangle, ArrowUpRight, Wrench } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Empty, PageTitle, Section, StatCard } from "@/components/dashboard/ui";
import { Badge, STATUS_TONE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/datetime/format";
import { formatUSD } from "@/lib/money";
import { vehicleName } from "@/lib/vehicle-name";
import { requireStaff } from "@/server/auth/guards";
import { getContainer } from "@/server/container";
import { dashboardSummary } from "@/server/services/admin-read";

export default async function AdminOverviewPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await requireStaff(locale, "/admin");
  const t = await getTranslations("Admin.overview");
  const te = await getTranslations("Enums");
  const s = await dashboardSummary(getContainer().db);

  const overdueReturns = s.returns.filter((r) => r.overdue).length;
  const when = (d: Date) => formatDateTime(d, locale, "dateTime");

  const bookingItem = (b: (typeof s.pickups)[number], date: Date, overdue: boolean) => (
    <li key={b.id}>
      <Link href={`/admin/bookings/${b.id}`} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-slate-50">
        <div className="min-w-0">
          <p className="truncate font-semibold text-navy-900">{vehicleName(b.vehicle.brand, b.vehicle.model)} · {b.customer.name}</p>
          <p className="text-xs text-muted">{b.bookingCode} · {when(date)}{b.driver ? ` · ${b.driver.user.name}` : ""}</p>
        </div>
        {overdue && <Badge tone="danger">{t("overdue")}</Badge>}
      </Link>
    </li>
  );

  return (
    <>
      <PageTitle title={t("title")} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 xl:grid-cols-6">
        <StatCard label={t("pickups")} value={s.pickups.length} />
        <StatCard label={t("returns")} value={s.returns.length} tone={overdueReturns ? "alert" : "default"} hint={overdueReturns ? `${overdueReturns} ${t("overdue")}` : undefined} />
        <StatCard label={t("activeRentals")} value={s.activeRentals} />
        <StatCard label={t("awaitingVerification")} value={s.pendingPayments.length} tone={s.pendingPayments.length ? "alert" : "default"} />
        <StatCard label={t("kycToReview")} value={s.pendingKycCount} tone={s.pendingKycCount ? "alert" : "default"} />
        <StatCard label={t("revenueToday")} value={formatUSD(s.revenueToday)} tone="money" />
        <StatCard label={t("revenueMonth")} value={formatUSD(s.revenueMonth)} tone="money" hint={t("revenueNote")} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Section title={t("pickups")}>
          {s.pickups.length === 0 ? <Empty>{t("nothingToday")}</Empty> : <ul>{s.pickups.map((b) => bookingItem(b, b.startTime, b.overdue))}</ul>}
        </Section>
        <Section title={t("returns")}>
          {s.returns.length === 0 ? <Empty>{t("nothingToday")}</Empty> : <ul>{s.returns.map((b) => bookingItem(b, b.endTime, b.overdue))}</ul>}
        </Section>

        <Section title={t("awaitingVerification")}>
          {s.pendingPayments.length === 0 ? (
            <Empty>{t("nothingToday")}</Empty>
          ) : (
            <ul>
              {s.pendingPayments.map((p) => (
                <li key={p.id}>
                  <Link href={`/admin/bookings/${p.bookingId}`} className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 hover:bg-slate-50">
                    <div>
                      <p className="font-semibold text-navy-900">{p.booking.customer.name}</p>
                      <p className="text-xs text-muted">{p.booking.bookingCode} · {when(p.createdAt)}</p>
                    </div>
                    <span className="inline-flex items-center gap-1 font-bold text-crimson-700">{formatUSD(p.amount.toString())}<ArrowUpRight className="size-4" aria-hidden /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title={t("documentAlerts")}>
          {s.documentAlerts.length === 0 ? (
            <Empty>{t("allGood")}</Empty>
          ) : (
            <ul>
              {s.documentAlerts.map((a, i) => (
                <li key={`${a.vehicleId}-${a.kind}-${i}`} className="flex items-center gap-3 rounded-xl px-3 py-2.5">
                  <AlertTriangle className={a.daysLeft < 0 ? "size-5 text-rose-600" : "size-5 text-amber-600"} aria-hidden />
                  <div>
                    <p className="font-semibold text-navy-900">{a.label}</p>
                    <p className="text-xs text-muted">{a.daysLeft < 0 ? t("expired", { kind: te(`documentKind.${a.kind}`), days: Math.abs(a.daysLeft) }) : t("expiresIn", { kind: te(`documentKind.${a.kind}`), days: a.daysLeft })}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {s.maintenanceDue.length > 0 && (
            <>
              <h3 className="mb-1 mt-4 text-sm font-bold text-navy-900">{t("maintenanceDue")}</h3>
              <ul>
                {s.maintenanceDue.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 rounded-xl px-3 py-2.5">
                    <Wrench className="size-5 text-slate-500" aria-hidden />
                    <div>
                      <p className="font-semibold text-navy-900">{vehicleName(m.vehicle.brand, m.vehicle.model)} · {te(`maintenanceType.${m.type}`)}</p>
                      <p className="text-xs text-muted">{t("dueIn", { days: m.daysUntil })}</p>
                    </div>
                    <Badge tone={STATUS_TONE.PENDING_PAYMENT}>{te(`maintenanceType.${m.type}`)}</Badge>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Section>
      </div>
    </>
  );
}
