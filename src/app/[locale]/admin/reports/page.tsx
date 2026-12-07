import { getTranslations, setRequestLocale } from "next-intl/server";
import { Empty, PageTitle, Section, StatCard, TableWrap, Td, Th } from "@/components/dashboard/ui";
import { Alert, Button, Input } from "@/components/ui";
import { getPathname } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { diliDateKey } from "@/lib/datetime/dili";
import { formatUSD } from "@/lib/money";
import { requireStaff } from "@/server/auth/guards";
import { getContainer } from "@/server/container";
import { ownerReport } from "@/server/services/admin-read";

/** Monthly P&L in USD. OWNER only (admins are redirected to the overview). */
export default async function AdminReportsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ month?: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const user = await requireStaff(locale, "/admin/reports");
  const t = await getTranslations("Admin.reports");
  const te = await getTranslations("Enums");

  if (user.role !== "OWNER") {
    return (
      <>
        <PageTitle title={t("title")} />
        <Alert tone="warning">{t("ownerOnly")}</Alert>
      </>
    );
  }

  const sp = await searchParams;
  const month = sp.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : diliDateKey(new Date()).slice(0, 7);
  const r = await ownerReport(getContainer().db, month);
  const empty = r.revenueByType.length === 0 && r.expensesByCategory.length === 0;

  return (
    <>
      <PageTitle
        title={t("title")}
        actions={
          <form action={getPathname({ href: "/admin/reports", locale })} method="get" className="flex items-center gap-2">
            <label htmlFor="month" className="text-sm font-semibold text-navy-900">{t("month")}</label>
            <Input id="month" name="month" type="month" defaultValue={month} className="w-44" />
            <Button type="submit" variant="dark" size="sm">OK</Button>
          </form>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label={t("revenue")} value={formatUSD(r.totals.revenue)} tone="money" />
        <StatCard label={t("expenses")} value={formatUSD(r.totals.operatingExpenses)} />
        <StatCard label={t("maintenance")} value={formatUSD(r.totals.maintenance)} />
        <StatCard label={t("net")} value={formatUSD(r.totals.net)} tone="money" />
        <StatCard label={t("deposits")} value={formatUSD(r.totals.depositsCollected)} />
      </div>

      {empty ? (
        <div className="mt-6"><Empty>{t("empty")}</Empty></div>
      ) : (
        <div className="mt-6 grid gap-6 xl:grid-cols-3">
          <Section title={t("byType")}>
            <ul className="divide-y divide-line text-sm">
              {r.revenueByType.map((x) => (
                <li key={x.type} className="flex justify-between py-2"><span>{te(`paymentType.${x.type as "FULL_PAYMENT"}`)}</span><span className="font-semibold tabular-nums">{formatUSD(x.amount)}</span></li>
              ))}
            </ul>
            <h3 className="mb-1 mt-4 text-sm font-bold text-navy-900">{t("byMethod")}</h3>
            <ul className="divide-y divide-line text-sm">
              {r.revenueByMethod.map((x) => (
                <li key={x.method} className="flex justify-between py-2"><span>{te(`paymentMethod.${x.method as "CASH"}`)}</span><span className="font-semibold tabular-nums">{formatUSD(x.amount)}</span></li>
              ))}
            </ul>
          </Section>

          <Section title={t("expensesByCategory")}>
            <ul className="divide-y divide-line text-sm">
              {r.expensesByCategory.map((x) => (
                <li key={x.category} className="flex justify-between py-2"><span>{te(`expenseCategory.${x.category as "FUEL"}`)}</span><span className="font-semibold tabular-nums">{formatUSD(x.amount)}</span></li>
              ))}
            </ul>
          </Section>

          <div className="xl:col-span-3">
            <h2 className="mb-3 font-display text-lg font-bold text-navy-900">{t("perVehicle")}</h2>
            <TableWrap>
              <thead><tr><Th>{t("vehicle")}</Th><Th className="text-right">{t("revenue")}</Th><Th className="text-right">{t("expenses")}</Th><Th className="text-right">{t("net")}</Th></tr></thead>
              <tbody>
                {r.perVehicle.map((v) => (
                  <tr key={v.label}><Td className="font-medium">{v.label}</Td><Td className="text-right tabular-nums">{formatUSD(v.revenue)}</Td><Td className="text-right tabular-nums">{formatUSD(v.expenses)}</Td><Td className="text-right font-semibold tabular-nums">{formatUSD(v.net)}</Td></tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
        </div>
      )}
    </>
  );
}
