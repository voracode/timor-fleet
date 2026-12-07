import { FileText, ShieldCheck, UserRound } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { BookingActions } from "@/components/site/BookingActions";
import { PageHero } from "@/components/site/PageHero";
import { VehiclePhoto } from "@/components/site/VehiclePhoto";
import { Badge, ButtonLink, Card, Container, STATUS_TONE } from "@/components/ui";
import { Link, redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { toDiliInputValue } from "@/lib/datetime/dili";
import { formatDateTime } from "@/lib/datetime/format";
import { formatUSD } from "@/lib/money";
import { parseImages } from "@/lib/vehicle-images";
import { vehicleName } from "@/lib/vehicle-name";
import { getCurrentUser } from "@/server/auth/current-user";
import { getContainer } from "@/server/container";
import { ApiError } from "@/server/http";
import { getBookingView } from "@/server/services/booking";

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Account" });
  return { title: t("booking") };
}

export default async function BookingDetailPage({ params }: Props) {
  const { locale: rawLocale, id } = await params;
  const locale = toLocale(rawLocale);
  setRequestLocale(locale);
  if (!z.string().uuid().safeParse(id).success) notFound();

  const user = await getCurrentUser();
  if (!user) redirect({ href: { pathname: "/login", query: { next: `/account/bookings/${id}` } }, locale });
  if (!user) return null;

  const { db } = getContainer();
  let b;
  try {
    b = await getBookingView(db, id, user);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }

  const t = await getTranslations();
  const l = locale;
  const [profile, raw] = await Promise.all([
    db.customerProfile.findUnique({ where: { userId: user.id }, select: { ktpObjectKey: true, simObjectKey: true, isVerified: true } }),
    db.booking.findUnique({ where: { id }, select: { startTime: true, endTime: true, driver: { select: { user: { select: { name: true, phone: true } } } } } }),
  ]);

  const holdActive = b.status === "PENDING_PAYMENT" && b.lockExpiresAt && new Date(b.lockExpiresAt) > new Date();
  const checkoutHref =
    holdActive && raw
      ? { pathname: "/checkout", query: { vehicle: b.vehicle.id, start: toDiliInputValue(raw.startTime), end: toDiliInputValue(raw.endTime), serviceType: b.serviceType } }
      : null;
  const receiptPayment = b.payments.find((p) => p.method === "BANK_TRANSFER" && p.status === "PENDING" && p.type === "FULL_PAYMENT");
  const canCancel = ["PENDING_PAYMENT", "WAITING_VERIFICATION", "CONFIRMED"].includes(b.status);
  const kycLabel = !profile?.ktpObjectKey ? t("Account.kycNone") : profile.isVerified ? t("Account.kycVerified") : t("Account.kycWaiting");
  const image = parseImages(b.vehicle.images)[0];

  return (
    <>
      <PageHero eyebrow={`${t("Account.booking")} ${b.bookingCode}`} title={vehicleName(b.vehicle.brand, b.vehicle.model)}>
        <div className="mt-5 flex flex-wrap items-center gap-4">
          <Badge tone={STATUS_TONE[b.status]} className="text-sm">{t(`Enums.bookingStatus.${b.status}`)}</Badge>
          <Link href="/account" className="text-sm font-semibold text-navy-900 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900">← {t("Account.backToList")}</Link>
        </div>
      </PageHero>
    <Container className="relative -mt-6 max-w-4xl pb-24 md:-mt-8">
      <div className="grid gap-6 md:grid-cols-[1fr_1.2fr]">
        <Card soft className="overflow-clip self-start">
          <div className="relative aspect-[16/10] bg-slate-50">
            <VehiclePhoto image={image} sizes="(min-width: 768px) 40vw, 100vw" fallbackAlt={vehicleName(b.vehicle.brand, b.vehicle.model)} />
          </div>
          <dl className="space-y-2 p-5 text-sm">
            <Row label={t("Account.pickup")} value={formatDateTime(b.startTime, l, "dateTime")} />
            <Row label={t("Account.return")} value={formatDateTime(b.endTime, l, "dateTime")} />
            <Row label={t("Checkout.service")} value={t(`Enums.serviceType.${b.serviceType}`)} />
            {b.vehicle.plateNumber && <Row label={t("Admin.booking.plate")} value={b.vehicle.plateNumber} />}
            {raw?.driver && <Row label={t("Account.driver")} value={`${raw.driver.user.name}${raw.driver.user.phone ? ` · ${raw.driver.user.phone}` : ""}`} />}
            <p className="pt-1 text-xs text-muted">{t("Search.timezoneNote")}</p>
          </dl>
        </Card>

        <div className="grid gap-6 self-start">
          <Card soft className="p-6">
            <h2 className="font-display text-xl text-navy-900">{t("Account.total")}</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <Row label={t("Admin.booking.base")} value={formatUSD(b.amounts.base)} />
              <Row label={t("Admin.booking.extra")} value={formatUSD(b.amounts.extraFees)} muted />
              {Number(b.amounts.overtime) > 0 && <Row label={t("Admin.booking.overtime")} value={formatUSD(b.amounts.overtime)} />}
              <div className="flex items-baseline justify-between border-t border-line pt-3">
                <dt className="font-bold text-navy-900">{t("Account.total")}</dt>
                <dd className="font-display text-3xl font-semibold text-navy-900">{formatUSD(b.amounts.total)}</dd>
              </div>
              <Row label={t("Account.deposit")} value={formatUSD(b.amounts.deposit)} muted />
            </dl>
          </Card>

          <Card soft className="p-6">
            <h2 className="font-display text-xl text-navy-900">{t("Account.payments")}</h2>
            {b.payments.length === 0 ? (
              <p className="mt-2 text-sm text-muted">{t("Account.noPayments")}</p>
            ) : (
              <ul className="mt-3 divide-y divide-line text-sm">
                {b.payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="font-semibold text-navy-900">{t(`Enums.paymentType.${p.type}`)}</p>
                      <p className="text-xs text-muted">{t(`Enums.paymentMethod.${p.method}`)}{p.paidAt ? ` · ${formatDateTime(p.paidAt, l, "dateTime")}` : ""}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold tabular-nums">{formatUSD(p.amount)}</p>
                      <Badge tone={p.status === "PAID" ? "success" : p.status === "FAILED" || p.status === "REJECTED" ? "danger" : "warning"}>{t(`Enums.paymentStatus.${p.status}`)}</Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {b.serviceType === "SELF_DRIVE" && (
            <Card soft className="flex items-center gap-4 p-6">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full border border-gold-500/50 bg-gold-500/10 text-gold-700">
                <ShieldCheck className="size-5" aria-hidden />
              </span>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{t("Account.identity")}</p>
                <p className="font-semibold text-navy-900">{kycLabel}</p>
              </div>
            </Card>
          )}

          <BookingActions bookingId={b.id} status={b.status} checkoutHref={checkoutHref} receiptPaymentId={receiptPayment?.id ?? null} canCancel={canCancel} />

          <div className="flex flex-wrap items-center gap-3">
            <ButtonLink href={`/account/bookings/${b.id}/invoice`} variant="outline" size="sm">
              <FileText className="size-4" aria-hidden />
              {t("Account.downloadInvoice")}
            </ButtonLink>
          </div>
          <p className="flex items-start gap-2 text-xs text-muted"><UserRound className="mt-0.5 size-4 shrink-0" aria-hidden />{t("Account.extensionNote")}</p>
        </div>
      </div>
    </Container>
    </>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 ${muted ? "text-muted" : ""}`}>
      <dt>{label}</dt>
      <dd className="text-right font-medium tabular-nums">{value}</dd>
    </div>
  );
}
