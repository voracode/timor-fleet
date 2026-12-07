import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageTitle, TableWrap, Td, Th } from "@/components/dashboard/ui";
import { Badge, cn } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/datetime/format";
import { vehicleName } from "@/lib/vehicle-name";
import { requireStaff } from "@/server/auth/guards";
import { getContainer } from "@/server/container";
import { fleetOverview } from "@/server/services/admin-read";

export default async function AdminFleetPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await requireStaff(locale, "/admin/fleet");
  const t = await getTranslations("Admin.fleet");
  const te = await getTranslations("Enums");
  const vehicles = await fleetOverview(getContainer().db);

  const countdown = (days: number) => (
    <span className={cn("font-semibold", days < 0 ? "text-rose-700" : days <= 30 ? "text-amber-700" : "text-slate-700")}>
      {days < 0 ? t("expired") : t("daysLeft", { days })}
    </span>
  );

  return (
    <>
      <PageTitle title={t("title")} />
      <TableWrap>
        <thead>
          <tr>
            <Th>{t("vehicle")}</Th><Th>{t("status")}</Th><Th className="text-right">{t("odometer")}</Th><Th>{t("next")}</Th><Th>{t("stnk")}</Th><Th>{t("insurance")}</Th><Th>{t("maintenance")}</Th>
          </tr>
        </thead>
        <tbody>
          {vehicles.map((v) => {
            const next = v.bookings[0];
            const m = v.maintenances[0];
            return (
              <tr key={v.id} className="hover:bg-slate-50">
                <Td><p className="font-semibold text-navy-900">{vehicleName(v.brand, v.model)}</p><p className="text-xs text-muted">{v.plateNumber} · {te(`vehicleCategory.${v.category}.name`)}</p></Td>
                <Td><Badge tone={v.status === "ACTIVE" ? "success" : v.status === "IN_MAINTENANCE" ? "warning" : "neutral"}>{te(`vehicleStatus.${v.status}`)}</Badge></Td>
                <Td className="text-right tabular-nums">{v.currentOdometer.toLocaleString("en-US")} km</Td>
                <Td className="text-xs">
                  {next ? (<><span className="font-semibold">{next.bookingCode}</span><br />{formatDateTime(next.startTime, locale, "dateTime")}</>) : <span className="text-muted">{t("available")}</span>}
                </Td>
                <Td>{countdown(v.daysToStnk)}</Td>
                <Td>{countdown(v.daysToInsurance)}</Td>
                <Td className="text-xs">{m ? `${te(`maintenanceType.${m.type}`)} · ${v.daysToMaintenance !== null && v.daysToMaintenance < 0 ? t("expired") : t("daysLeft", { days: v.daysToMaintenance ?? 0 })}` : <span className="text-muted">{t("none")}</span>}</Td>
              </tr>
            );
          })}
        </tbody>
      </TableWrap>
      <p className="mt-3 text-xs text-muted"><Link href="/admin/timeline" className="font-semibold text-navy-900 hover:underline">→ {t("title")}</Link></p>
    </>
  );
}
