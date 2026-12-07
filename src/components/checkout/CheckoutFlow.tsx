"use client";

import { CheckCircle2, Clock, Hourglass, ShieldCheck } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { VehiclePhotoClient } from "@/components/site/VehiclePhotoClient";
import { Alert, Button, ButtonLink, Card, cn } from "@/components/ui";
import { Link, useRouter } from "@/i18n/navigation";
import type { Locale } from "@/i18n/routing";
import { api } from "@/lib/api-client";
import { formatDateTime } from "@/lib/datetime/format";
import { formatUSD } from "@/lib/money";
import type { VehicleImage } from "@/lib/vehicle-images";
import { formatCountdown, useCountdown } from "@/lib/use-countdown";
import { useApiError } from "@/lib/use-api-error";
import { AuthForm } from "./AuthForm";
import { KycUploader } from "./KycUploader";
import { PaymentPanel } from "./PaymentPanel";

type BookingInfo = { id: string; bookingCode: string; status: string; lockExpiresAt: string | null };

export type CheckoutProps = {
  vehicle: { id: string; name: string; image?: VehicleImage };
  params: { start: string; end: string; serviceType: "SELF_DRIVE" | "WITH_DRIVER" };
  /** ISO instants for display. */
  window: { start: string; end: string };
  quote: { days: number; totalAmount: string; depositAmount: string; baseAmount: string; extraFees: string };
  user: { id: string; name: string; role: string } | null;
  kyc: { submitted: boolean; verified: boolean };
  resume: BookingInfo | null;
  bankInfo: string | null;
  stripeKey: string | null;
};

type Stage = "details" | "pay" | "waiting" | "confirmed" | "expired";

export function CheckoutFlow(p: CheckoutProps) {
  const t = useTranslations("Checkout");
  const tSearch = useTranslations("Search");
  const tEnum = useTranslations("Enums.serviceType");
  const tErr = useTranslations("Errors");
  const describe = useApiError();
  const router = useRouter();
  const locale = useLocale() as Locale;

  const [booking, setBooking] = useState<BookingInfo | null>(p.resume);
  const [stage, setStage] = useState<Stage>(p.resume ? (p.resume.status === "CONFIRMED" ? "confirmed" : p.resume.status === "WAITING_VERIFICATION" ? "waiting" : "pay") : "details");
  const [kycSaved, setKycSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const holdSeconds = useCountdown(stage === "pay" ? booking?.lockExpiresAt ?? null : null);
  const expired = stage === "expired" || (stage === "pay" && holdSeconds === 0);

  const isCustomer = p.user?.role === "CUSTOMER";
  const needsKyc = p.params.serviceType === "SELF_DRIVE" && !p.kyc.submitted && !kycSaved;

  async function createBooking() {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ booking: BookingInfo }>("/api/bookings", {
        body: { vehicleId: p.vehicle.id, serviceType: p.params.serviceType, start: p.params.start, end: p.params.end },
      });
      setBooking(res.booking);
      setStage("pay");
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  const fmt = (iso: string) => formatDateTime(iso, locale, "dateTime");

  return (
    <div className="grid gap-8 lg:grid-cols-[1.35fr_1fr]">
      {/* Main column */}
      <div className="order-2 lg:order-1">
        <Card className="p-5 sm:p-7">
          {stage === "confirmed" && booking && (
            <Done icon={<CheckCircle2 className="size-10 text-emerald-600" aria-hidden />} title={t("confirmedTitle")} body={t("confirmedBody")} code={booking.bookingCode} bookingId={booking.id} />
          )}
          {stage === "waiting" && booking && (
            <Done icon={<Hourglass className="size-10 text-amber-600" aria-hidden />} title={t("waitingTitle")} body={t("receiptSent")} code={booking.bookingCode} bookingId={booking.id} />
          )}

          {expired && (
            <div className="grid gap-4">
              <Alert tone="danger">{t("holdExpired")}</Alert>
              <ButtonLink href="/vehicles" variant="outline" className="justify-self-start">{t("searchAgain")}</ButtonLink>
            </div>
          )}

          {stage === "pay" && !expired && booking && (
            <div className="grid gap-6">
              <div className="flex items-center gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <Clock className="size-5 shrink-0" aria-hidden />
                <div>
                  <p className="font-semibold">{t("holdTitle")} · {t("reference")} {booking.bookingCode}</p>
                  <p aria-live="polite">{t("holdLeft", { time: holdSeconds === null ? "…" : formatCountdown(holdSeconds) })}</p>
                </div>
              </div>
              <PaymentPanel
                bookingId={booking.id}
                bookingCode={booking.bookingCode}
                amount={p.quote.totalAmount}
                deposit={p.quote.depositAmount}
                bankInfo={p.bankInfo}
                stripeKey={p.stripeKey}
                onConfirmed={() => { setStage("confirmed"); router.refresh(); }}
                onReceiptSent={() => setStage("waiting")}
              />
            </div>
          )}

          {stage === "details" && (
            <div className="grid gap-6">
              {!p.user && (
                <>
                  <Alert tone="info">{t("needAccount")}</Alert>
                  <AuthForm onSuccess={() => router.refresh()} />
                </>
              )}

              {p.user && !isCustomer && <Alert tone="warning">{tErr("codes.FORBIDDEN")}</Alert>}

              {p.user && isCustomer && needsKyc && <KycUploader onSaved={() => { setKycSaved(true); router.refresh(); }} />}

              {p.user && isCustomer && !needsKyc && (
                <div className="grid gap-5">
                  {p.params.serviceType === "SELF_DRIVE" && (
                    <Alert tone={p.kyc.verified ? "success" : "info"} className="flex items-center gap-2">
                      <ShieldCheck className="size-5 shrink-0" aria-hidden />
                      {p.kyc.verified ? t("kycVerified") : kycSaved ? t("kycSaved") : t("kycOnFile")}
                    </Alert>
                  )}
                  {error && <Alert tone="danger">{error}</Alert>}
                  <Button size="lg" onClick={createBooking} loading={busy} className="justify-self-start">
                    {t("continue")}
                  </Button>
                  <p className="text-xs text-muted">{t("depositLater", { amount: formatUSD(p.quote.depositAmount) })}</p>
                </div>
              )}
            </div>
          )}
        </Card>
      </div>

      {/* Summary */}
      <aside className="order-1 lg:order-2 lg:sticky lg:top-24 lg:self-start">
        <Card className="overflow-hidden">
          <div className="relative aspect-[16/9] bg-slate-50">
            <VehiclePhotoClient image={p.vehicle.image} alt={p.vehicle.name} />
          </div>
          <div className="p-5">
            <h2 className="font-display text-lg font-bold text-navy-900">{t("summary")}</h2>
            <p className="mt-1 text-lg font-semibold text-navy-900">{p.vehicle.name}</p>
            <dl className="mt-3 space-y-2 text-sm">
              <SummaryRow label={t("pickup")} value={fmt(p.window.start)} />
              <SummaryRow label={t("return")} value={fmt(p.window.end)} />
              <SummaryRow label={t("service")} value={tEnum(p.params.serviceType)} />
              <div className="flex items-baseline justify-between border-t border-line pt-3">
                <dt className="font-bold text-navy-900">{t("amountDue")}</dt>
                <dd className={cn("text-2xl font-extrabold text-crimson-700")}>{formatUSD(p.quote.totalAmount)}</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-muted">{tSearch("timezoneNote")}</p>
            <Link href={{ pathname: `/vehicles/${p.vehicle.id}`, query: p.params }} className="mt-3 inline-block text-xs font-semibold text-muted hover:text-navy-900">
              ← {t("changeSelection")}
            </Link>
          </div>
        </Card>
      </aside>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted">{label}</dt>
      <dd className="text-right font-medium text-navy-900">{value}</dd>
    </div>
  );
}

function Done({ icon, title, body, code, bookingId }: { icon: React.ReactNode; title: string; body: string; code: string; bookingId: string }) {
  const t = useTranslations("Checkout");
  return (
    <div className="grid justify-items-center gap-3 py-6 text-center">
      {icon}
      <h2 className="font-display text-2xl font-extrabold text-navy-900">{title}</h2>
      <p className="max-w-md text-slate-700">{body}</p>
      <p className="rounded-full bg-surface px-4 py-1.5 text-sm">
        {t("reference")}: <strong className="text-navy-900">{code}</strong>
      </p>
      <ButtonLink href={`/account/bookings/${bookingId}`} size="lg" className="mt-2">
        {t("viewBooking")}
      </ButtonLink>
    </div>
  );
}
