"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ReceiptUploader } from "@/components/checkout/ReceiptUploader";
import { Alert, Button, ButtonLink, Field, Input } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { useApiError } from "@/lib/use-api-error";

/** Customer actions on one booking: continue payment, upload a bank-transfer receipt, cancel. */
export function BookingActions({
  bookingId,
  status,
  checkoutHref,
  receiptPaymentId,
  canCancel,
}: {
  bookingId: string;
  status: string;
  checkoutHref: { pathname: string; query: Record<string, string> } | null;
  receiptPaymentId: string | null;
  canCancel: boolean;
}) {
  const t = useTranslations("Account");
  const describe = useApiError();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/bookings/${bookingId}/transition`, { body: { to: "CANCELLED", ...(reason.trim() ? { reason: reason.trim() } : {}) } });
      router.refresh();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      {status === "PENDING_PAYMENT" && checkoutHref && (
        <ButtonLink href={checkoutHref} className="justify-self-start">{t("continueCheckout")}</ButtonLink>
      )}

      {receiptPaymentId && (
        <div className="rounded-xl border border-line p-4">
          <ReceiptUploader bookingId={bookingId} paymentId={receiptPaymentId} onSent={() => router.refresh()} />
        </div>
      )}

      {canCancel && !confirming && (
        <Button variant="danger" onClick={() => setConfirming(true)} className="justify-self-start">{t("cancel")}</Button>
      )}
      {canCancel && confirming && (
        <div className="grid gap-3 rounded-xl border border-crimson-600/30 bg-crimson-600/5 p-4">
          <p className="font-semibold text-navy-900">{t("cancelConfirm")}</p>
          <Field label={t("reason")} htmlFor="cancel-reason">
            <Input id="cancel-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
          </Field>
          {error && <Alert tone="danger">{error}</Alert>}
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => setConfirming(false)}>{t("cancelKeep")}</Button>
            <Button variant="primary" size="sm" loading={busy} onClick={cancel}>{t("cancelYes")}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
