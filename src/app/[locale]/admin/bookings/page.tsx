import { Search } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Empty, PageTitle, TableWrap, Td, Th } from "@/components/dashboard/ui";
import { Badge, Button, Input, STATUS_TONE, Select } from "@/components/ui";
import { Link, getPathname } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/datetime/format";
import { formatUSD } from "@/lib/money";
import { vehicleName } from "@/lib/vehicle-name";
import { requireStaff } from "@/server/auth/guards";
import { getContainer } from "@/server/container";
import { listBookingsAdmin } from "@/server/services/admin-read";

const STATUSES = ["PENDING_PAYMENT", "WAITING_VERIFICATION", "CONFIRMED", "ONGOING", "COMPLETED", "CANCELLED", "EXPIRED"] as const;

export default async function AdminBookingsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ status?: string; q?: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await requireStaff(locale, "/admin/bookings");
  const sp = await searchParams;
  const t = await getTranslations("Admin.bookings");
  const te = await getTranslations("Enums");

  const status = (STATUSES as readonly string[]).includes(sp.status ?? "") ? (sp.status as (typeof STATUSES)[number]) : undefined;
  const rows = await listBookingsAdmin(getContainer().db, { status, q: sp.q });

  return (
    <>
      <PageTitle title={t("title")} />
      <form action={getPathname({ href: "/admin/bookings", locale })} method="get" className="mb-4 flex flex-wrap gap-2">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input name="q" defaultValue={sp.q ?? ""} placeholder={t("search")} className="pl-10" />
        </div>
        <Select name="status" defaultValue={status ?? ""} className="w-56">
          <option value="">{t("allStatuses")}</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{te(`bookingStatus.${s}`)}</option>
          ))}
        </Select>
        <Button type="submit" variant="dark">{t("title")}</Button>
      </form>

      {rows.length === 0 ? (
        <Empty>{t("none")}</Empty>
      ) : (
        <TableWrap>
          <thead>
            <tr>
              <Th>{t("code")}</Th><Th>{t("customer")}</Th><Th>{t("vehicle")}</Th><Th>{t("dates")}</Th><Th>{t("status")}</Th><Th className="text-right">{t("total")}</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id} className="hover:bg-slate-50">
                <Td>
                  <Link href={`/admin/bookings/${b.id}`} className="font-semibold text-navy-900 hover:text-crimson-700 hover:underline">{b.bookingCode}</Link>
                  <p className="text-xs text-muted">{te(`serviceType.${b.serviceType}`)}{b.driver ? ` · ${b.driver.user.name}` : ""}</p>
                </Td>
                <Td><p className="font-medium">{b.customer.name}</p><p className="text-xs text-muted">{b.customer.phone}</p></Td>
                <Td>{vehicleName(b.vehicle.brand, b.vehicle.model)}<p className="text-xs text-muted">{b.vehicle.plateNumber}</p></Td>
                <Td className="whitespace-nowrap text-xs">{formatDateTime(b.startTime, locale, "dateTime")}<br />{formatDateTime(b.endTime, locale, "dateTime")}</Td>
                <Td>
                  <Badge tone={STATUS_TONE[b.status]}>{te(`bookingStatus.${b.status}`)}</Badge>
                  {b.payments.length > 0 && <p className="mt-1 text-xs font-semibold text-amber-700">{t("toVerify")}</p>}
                </Td>
                <Td className="text-right font-semibold tabular-nums">{formatUSD(b.totalAmount.toString())}</Td>
              </tr>
            ))}
          </tbody>
        </TableWrap>
      )}
    </>
  );
}
