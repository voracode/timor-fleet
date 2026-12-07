"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { Banknote, CreditCard, Landmark } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { Alert, Button, Spinner, cn } from "@/components/ui";
import { api } from "@/lib/api-client";
import { formatUSD } from "@/lib/money";
import { useApiError } from "@/lib/use-api-error";
import { ReceiptUploader } from "./ReceiptUploader";

type Method = "STRIPE" | "BANK_TRANSFER" | "CASH";
type PaymentStart = { paymentId: string; stripe?: { clientSecret: string }; bankTransfer?: { reference: string } };

/** Poll the booking until the webhook has confirmed it (or give up quietly — the account page shows the final state). */
async function waitForConfirmed(bookingId: string): Promise<boolean> {
  for (let i = 0; i < 20; i++) {
    const b = await api<{ status: string }>(`/api/bookings/${bookingId}`).catch(() => null);
    if (b?.status === "CONFIRMED") return true;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

export function PaymentPanel({
  bookingId,
  bookingCode,
  amount,
  deposit,
  bankInfo,
  stripeKey,
  onConfirmed,
  onReceiptSent,
}: {
  bookingId: string;
  bookingCode: string;
  amount: string;
  deposit: string;
  bankInfo: string | null;
  stripeKey: string | null;
  onConfirmed: () => void;
  onReceiptSent: () => void;
}) {
  const t = useTranslations("Checkout");
  const te = useTranslations("Enums.paymentMethod");
  const describe = useApiError();
  const [method, setMethod] = useState<Method>(stripeKey ? "STRIPE" : "BANK_TRANSFER");
  const [start, setStart] = useState<PaymentStart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Start (or resume — the API is idempotent) the chosen payment whenever the method changes.
  useEffect(() => {
    setStart(null);
    setError(null);
    if (method === "CASH" || (method === "STRIPE" && !stripeKey)) return;
    let cancelled = false;
    setLoading(true);
    api<PaymentStart>(`/api/bookings/${bookingId}/payments`, { body: { method, type: "FULL_PAYMENT" } })
      .then((r) => !cancelled && setStart(r))
      .catch((e) => !cancelled && setError(describe(e)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [method, bookingId, stripeKey]);

  const tabs: Array<{ id: Method; icon: typeof CreditCard; label: string }> = [
    { id: "STRIPE", icon: CreditCard, label: t("methodCard") },
    { id: "BANK_TRANSFER", icon: Landmark, label: t("methodBank") },
    { id: "CASH", icon: Banknote, label: t("methodCash") },
  ];

  return (
    <section className="grid gap-5">
      <div className="flex items-end justify-between gap-4">
        <h2 className="font-display text-xl font-bold text-navy-900">{t("payTitle")}</h2>
        <p className="text-right text-sm text-muted">
          {t("amountDue")}
          <span className="block text-2xl font-extrabold text-crimson-700">{formatUSD(amount)}</span>
        </p>
      </div>
      <p className="-mt-2 text-xs text-muted">{t("depositLater", { amount: formatUSD(deposit) })}</p>

      <div role="tablist" aria-label={t("payTitle")} className="grid grid-cols-3 gap-2">
        {tabs.map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={method === id}
            onClick={() => setMethod(id)}
            className={cn(
              "flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-center text-xs font-semibold transition-colors sm:text-sm",
              method === id ? "border-navy-900 bg-navy-900 text-white" : "border-line bg-white text-navy-900 hover:bg-surface",
            )}
          >
            <Icon className="size-5" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      {error && <Alert tone="danger">{error}</Alert>}
      {loading && <div className="flex justify-center py-6"><Spinner /></div>}

      {method === "STRIPE" && !stripeKey && <Alert tone="warning">{t("cardUnavailable")}</Alert>}
      {method === "STRIPE" && stripeKey && start?.stripe && <CardPayment stripeKey={stripeKey} clientSecret={start.stripe.clientSecret} bookingId={bookingId} amount={amount} onConfirmed={onConfirmed} />}

      {method === "BANK_TRANSFER" && start && (
        <div className="grid gap-4">
          <div>
            <h3 className="font-semibold text-navy-900">{t("bankTitle")}</h3>
            <p className="mt-1 text-sm text-slate-700">{t("bankInstructions", { amount: formatUSD(amount), reference: start.bankTransfer?.reference ?? bookingCode })}</p>
            {bankInfo ? (
              <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-surface p-4 font-sans text-sm text-navy-900">{bankInfo}</pre>
            ) : (
              <Alert tone="warning" className="mt-3">{t("bankDetailsMissing")}</Alert>
            )}
          </div>
          <ReceiptUploader bookingId={bookingId} paymentId={start.paymentId} onSent={onReceiptSent} />
        </div>
      )}

      {method === "CASH" && (
        <div className="grid gap-2">
          <h3 className="font-semibold text-navy-900">{t("cashTitle")}</h3>
          <p className="text-sm text-slate-700">{t("cashInstructions")}</p>
          <Alert tone="info">{t("cashStarted")} · {te("CASH")} · <strong>{bookingCode}</strong></Alert>
        </div>
      )}
    </section>
  );
}

function CardPayment({ stripeKey, clientSecret, bookingId, amount, onConfirmed }: { stripeKey: string; clientSecret: string; bookingId: string; amount: string; onConfirmed: () => void }) {
  const stripePromise = useMemo<Promise<Stripe | null>>(() => loadStripe(stripeKey), [stripeKey]);
  return (
    <Elements stripe={stripePromise} options={{ clientSecret, appearance: { theme: "stripe", variables: { colorPrimary: "#a61c3c", borderRadius: "12px" } } }}>
      <CardForm bookingId={bookingId} amount={amount} onConfirmed={onConfirmed} />
    </Elements>
  );
}

function CardForm({ bookingId, amount, onConfirmed }: { bookingId: string; amount: string; onConfirmed: () => void }) {
  const t = useTranslations("Checkout");
  const stripe = useStripe();
  const elements = useElements();
  const locale = useLocale();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    setError(null);
    const prefix = locale === "en" ? "" : `/${locale}`;
    const { error: stripeError } = await stripe.confirmPayment({
      elements,
      confirmParams: { return_url: `${window.location.origin}${prefix}/account/bookings/${bookingId}` },
      redirect: "if_required", // 3-D Secure may still redirect; the account page then shows the result
    });
    if (stripeError) {
      setError(stripeError.message ?? null);
      setBusy(false);
      return;
    }
    // Paid. The webhook confirms the booking; wait for it so the customer sees the final state.
    if (await waitForConfirmed(bookingId)) onConfirmed();
    else window.location.assign(`${window.location.origin}${prefix}/account/bookings/${bookingId}`);
  }

  return (
    <form onSubmit={pay} className="grid gap-4">
      <PaymentElement />
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" size="lg" loading={busy} disabled={!stripe}>
        {busy ? t("paying") : t("payNow", { amount: formatUSD(amount) })}
      </Button>
    </form>
  );
}
