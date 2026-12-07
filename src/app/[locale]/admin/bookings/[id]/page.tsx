import { AlertTriangle, ShieldCheck } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { BookingStaffActions } from "@/components/dashboard/BookingStaffActions";
import { FileLink } from "@/components/dashboard/FileLink";
import { HandoverForm } from "@/components/dashboard/HandoverForm";
import { PageTitle, Section } from "@/components/dashboard/ui";
import { Alert, Badge, Card, STATUS_TONE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/datetime/format";
import { formatUSD } from "@/lib/money";
import { vehicleName } from "@/lib/vehicle-name";
import { requireStaff } from "@/server/auth/guards";
import { getContainer } from "@/server/container";
import { getBookingAdmin } from "@/server/services/admin-read";
import { RENTAL_POLICY } from "@/server/services/pricing";

export default async function AdminBookingPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale: rawLocale, id } = await params;
  const locale = toLocale(rawLocale);
  setRequestLocale(locale);
  await requireStaff(locale, `/admin/bookings/${id}`);
  if (!z.string().uuid().safeParse(id).success) notFound();

  const data = await getBookingAdmin(getContainer().db, id);
  if (!data) notFound();
  const { booking: b, audit, drivers } = data;

  const t = await getTranslations("Admin.booking");
  const th = await getTranslations("Admin.handover");
  const tc = await getTranslations("Admin.customers");
  const te = await getTranslations("Enums");
  const when = (d: Date) => formatDateTime(d, locale, "dateTime");

  const profile = b.customer.customerProfile;
  const paid = (type: string) => b.payments.some((p) => p.type === type && p.status === "PAID");
  const checkOut = b.handovers.find((h) => h.type === "CHECK_OUT" && h.vehicleId === b.vehicleId);
  const handoverType = b.status === "CONFIRMED" ? ("CHECK_OUT" as const) : b.status === "ONGOING" ? ("CHECK_IN" as const) : null;

  return (
    <>
      <PageTitle
        title={b.bookingCode}
        subtitle={`${vehicleName(b.vehicle.brand, b.vehicle.model)} · ${b.customer.name}`}
        actions={<Badge tone={STATUS_TONE[b.status]} className="text-sm">{te(`bookingStatus.${b.status}`)}</Badge>}
      />
      <Link href="/admin/bookings" className="-mt-4 mb-4 inline-block text-sm font-semibold text-muted hover:text-navy-900">← {t("back")}</Link>

      {profile?.isBlacklisted && (
        <Alert tone="danger" className="mb-4 flex items-start gap-2"><AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden /><span><strong>{tc("blacklisted")}.</strong> {profile.blacklistReason}</span></Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
        <div className="grid content-start gap-6">
          <Section title={t("customer")}>
            <p className="font-semibold text-navy-900">{b.customer.name}</p>
            <p className="text-sm text-slate-700">{b.customer.email}</p>
            <p className="text-sm text-slate-700">{b.customer.phone} · {b.customer.preferredLocale.toUpperCase()}</p>
            {b.serviceType === "SELF_DRIVE" && (
              <div className="mt-4 grid gap-2 rounded-xl bg-slate-50 p-3">
                <p className="flex items-center gap-2 text-sm font-semibold text-navy-900"><ShieldCheck className="size-4 text-crimson-600" aria-hidden />{t("kycStatus")}: {!profile?.ktpObjectKey ? "—" : profile.isVerified ? <Badge tone="success">✓</Badge> : <Badge tone="warning">…</Badge>}</p>
                {profile?.ktpObjectKey && profile.simObjectKey && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <FileLink fileKey={profile.ktpObjectKey} label={t("viewId")} />
                    <FileLink fileKey={profile.simObjectKey} label={t("viewLicence")} />
                  </div>
                )}
                <Link href={{ pathname: "/admin/customers", query: { filter: "all", q: b.customer.email } }} className="text-xs font-semibold text-crimson-700 hover:underline">→ {t("customerDocs")}</Link>
              </div>
            )}
          </Section>

          <Section title={t("vehicle")}>
            <p className="font-semibold text-navy-900">{vehicleName(b.vehicle.brand, b.vehicle.model)}</p>
            <dl className="mt-2 grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-muted">{t("plate")}</dt><dd className="font-medium">{b.vehicle.plateNumber}</dd>
              <dt className="text-muted">{t("service")}</dt><dd className="font-medium">{te(`serviceType.${b.serviceType}`)}</dd>
              <dt className="text-muted">{t("period")}</dt><dd className="font-medium">{when(b.startTime)}<br />{when(b.endTime)}</dd>
              <dt className="text-muted">{t("bufferUntil")}</dt><dd className="font-medium">{when(b.effectiveEndTime)}</dd>
              {b.driver && (<><dt className="text-muted">{t("assignDriver")}</dt><dd className="font-medium">{b.driver.user.name} · {b.driver.user.phone}</dd></>)}
            </dl>
          </Section>

          <Section title={t("amounts")}>
            <dl className="grid grid-cols-2 gap-y-2 text-sm">
              <dt className="text-muted">{t("base")}</dt><dd className="text-right tabular-nums">{formatUSD(b.baseAmount.toString())}</dd>
              <dt className="text-muted">{t("extra")}</dt><dd className="text-right tabular-nums">{formatUSD(b.extraFees.toString())}</dd>
              <dt className="text-muted">{t("overtime")}</dt><dd className="text-right tabular-nums">{formatUSD(b.overtimeFee.toString())}</dd>
              <dt className="border-t border-line pt-2 font-bold text-navy-900">{t("total")}</dt><dd className="border-t border-line pt-2 text-right text-xl font-extrabold text-crimson-700 tabular-nums">{formatUSD(b.totalAmount.toString())}</dd>
              <dt className="text-muted">{t("deposit")}</dt><dd className="text-right tabular-nums">{formatUSD(b.depositAmount.toString())}</dd>
            </dl>
          </Section>

          <Section title={t("handovers")}>
            {b.handovers.length === 0 ? (
              <p className="text-sm text-muted">{t("noHandovers")}</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {b.handovers.map((h) => (
                  <li key={h.id} className="grid gap-2 py-3">
                    <p className="font-semibold text-navy-900">{h.type === "CHECK_OUT" ? th("checkOutTitle") : th("checkInTitle")}</p>
                    <p className="text-xs text-muted">{when(h.recordedAt)} · {h.recordedBy.name} · {h.odometer.toLocaleString("en-US")} km · {te(`fuelLevel.${h.fuelLevel}`)}</p>
                    <p className="text-xs text-slate-700">{Object.entries(h.checklistJson as Record<string, boolean>).map(([k, v]) => `${v ? "✓" : "✗"} ${k in { stnk: 1, spareTire: 1, jack: 1, firstAidKit: 1 } ? th(k as "stnk") : k}`).join("  ·  ")}</p>
                    <div className="flex flex-wrap gap-2">
                      {h.customerSignatureKey && <FileLink fileKey={h.customerSignatureKey} label={th("signature")} />}
                      {(h.photoKeysJson as string[]).map((k, i) => <FileLink key={k} fileKey={k} label={`${th("photos")} ${i + 1}`} />)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>

        <div className="grid content-start gap-6">
          <Card className="p-5">
            <BookingStaffActions
              bookingId={b.id}
              status={b.status}
              serviceType={b.serviceType}
              driverId={b.driverId}
              fullPaid={paid("FULL_PAYMENT")}
              depositPaid={paid("DEPOSIT")}
              drivers={drivers.map((d) => ({ userId: d.userId, name: d.user.name, status: d.status }))}
              payments={b.payments.map((p) => ({ id: p.id, type: p.type, method: p.method, status: p.status, amount: p.amount.toString(), proofKey: p.proofObjectKey }))}
            />
          </Card>

          {handoverType && (
            <Card className="p-5">
              <HandoverForm
                bookingId={b.id}
                type={handoverType}
                baseOdometer={handoverType === "CHECK_IN" ? (checkOut?.odometer ?? b.vehicle.currentOdometer) : b.vehicle.currentOdometer}
                scheduledEnd={b.endTime.toISOString()}
                overtimeRatePerHour={b.vehicle.overtimePricePerHour.toString()}
                graceMinutes={RENTAL_POLICY.overtimeGraceMinutes}
                canOverride
              />
            </Card>
          )}

          <Section title={t("audit")}>
            <ul className="divide-y divide-line text-xs">
              {audit.map((a) => (
                <li key={a.id} className="py-2">
                  <p className="font-semibold text-navy-900">{a.action}</p>
                  <p className="text-muted">{when(a.createdAt)} · {a.actor ? `${a.actor.name} (${a.actor.role})` : "system"}</p>
                  {a.newValues != null && <p className="mt-0.5 break-words font-mono text-[11px] text-slate-600">{JSON.stringify(a.newValues).slice(0, 220)}</p>}
                </li>
              ))}
            </ul>
          </Section>
        </div>
      </div>
    </>
  );
}
