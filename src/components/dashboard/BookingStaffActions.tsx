"use client";

import { Ban, BadgeCheck, Banknote, Check, UserRoundCheck, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Alert, Badge, Button, Field, Input, Select } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";
import { api, ApiClientError } from "@/lib/api-client";
import { formatUSD } from "@/lib/money";
import { useApiError } from "@/lib/use-api-error";
import { FileLink } from "./FileLink";

export type StaffPayment = {
  id: string;
  type: string;
  method: string;
  status: string;
  amount: string;
  proofKey: string | null;
};

/** Everything staff can do on one booking: verify receipts, record cash, confirm / cancel, assign the driver. */
export function BookingStaffActions({
  bookingId,
  status,
  serviceType,
  driverId,
  payments,
  fullPaid,
  depositPaid,
  drivers,
}: {
  bookingId: string;
  status: string;
  serviceType: string;
  driverId: string | null;
  payments: StaffPayment[];
  fullPaid: boolean;
  depositPaid: boolean;
  drivers: Array<{ userId: string; name: string; status: string }>;
}) {
  const t = useTranslations("Admin.booking");
  const te = useTranslations("Enums");
  const describe = useApiError();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [forcing, setForcing] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [driver, setDriver] = useState(driverId ?? "");

  async function run(name: string, fn: () => Promise<unknown>) {
    setBusy(name);
    setError(null);
    try {
      await fn();
      setCancelling(false);
      setForcing(false);
      router.refresh();
    } catch (err) {
      if (name === "confirm" && err instanceof ApiClientError && err.code === "PAYMENT_INCOMPLETE") setForcing(true);
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  }

  const transition = (to: string, extra: Record<string, unknown> = {}) => api(`/api/bookings/${bookingId}/transition`, { body: { to, ...extra } });
  const open = status === "PENDING_PAYMENT" || status === "WAITING_VERIFICATION";
  const active = open || status === "CONFIRMED" || status === "ONGOING";

  return (
    <div className="grid gap-6">
      {/* Payments */}
      <div>
        <h3 className="mb-2 font-display text-base font-bold text-navy-900">{t("payments")}</h3>
        {payments.length === 0 && <p className="text-sm text-muted">{t("noPayments")}</p>}
        <ul className="divide-y divide-line">
          {payments.map((p) => (
            <li key={p.id} className="grid gap-2 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <p className="font-semibold text-navy-900">{te(`paymentType.${p.type as "FULL_PAYMENT"}`)} · {te(`paymentMethod.${p.method as "CASH"}`)}</p>
                  <Badge tone={p.status === "PAID" ? "success" : p.status === "FAILED" || p.status === "REJECTED" ? "danger" : "warning"}>{te(`paymentStatus.${p.status as "PAID"}`)}</Badge>
                </div>
                <p className="text-lg font-bold tabular-nums text-navy-900">{formatUSD(p.amount)}</p>
              </div>
              {p.proofKey && <FileLink fileKey={p.proofKey} label={t("viewReceipt")} />}
              {p.status === "PENDING_VERIFICATION" && (
                <div className="flex gap-2">
                  <Button size="sm" loading={busy === `ok-${p.id}`} onClick={() => run(`ok-${p.id}`, () => api(`/api/payments/${p.id}/verify`, { body: { approve: true } }))}><Check className="size-4" aria-hidden />{t("approve")}</Button>
                  <Button size="sm" variant="danger" loading={busy === `no-${p.id}`} onClick={() => run(`no-${p.id}`, () => api(`/api/payments/${p.id}/verify`, { body: { approve: false } }))}><X className="size-4" aria-hidden />{t("reject")}</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-2 flex flex-wrap gap-2">
          {open && !fullPaid && (
            <Button size="sm" variant="outline" loading={busy === "cash"} onClick={() => run("cash", () => api(`/api/bookings/${bookingId}/payments`, { body: { method: "CASH", type: "FULL_PAYMENT" } }))}><Banknote className="size-4" aria-hidden />{t("recordCash")}</Button>
          )}
          {active && !depositPaid && (
            <Button size="sm" variant="outline" loading={busy === "deposit"} onClick={() => run("deposit", () => api(`/api/bookings/${bookingId}/payments`, { body: { method: "CASH", type: "DEPOSIT" } }))}><Banknote className="size-4" aria-hidden />{t("recordDeposit")}</Button>
          )}
        </div>
      </div>

      {/* Booking state */}
      {(open || status === "CONFIRMED") && (
        <div className="grid gap-3">
          <h3 className="font-display text-base font-bold text-navy-900">{t("actions")}</h3>
          <div className="flex flex-wrap gap-2">
            {open && !forcing && (
              <Button size="sm" loading={busy === "confirm"} onClick={() => run("confirm", () => transition("CONFIRMED"))}><BadgeCheck className="size-4" aria-hidden />{t("confirmBooking")}</Button>
            )}
            {!cancelling && <Button size="sm" variant="danger" onClick={() => setCancelling(true)}><Ban className="size-4" aria-hidden />{t("cancelBooking")}</Button>}
          </div>
          {forcing && (
            <div className="grid gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3">
              <Field label={t("overrideReason")} htmlFor="override-reason"><Input id="override-reason" value={overrideReason} maxLength={500} onChange={(e) => setOverrideReason(e.target.value)} /></Field>
              <Button size="sm" disabled={overrideReason.trim().length < 5} loading={busy === "force"} onClick={() => run("force", () => transition("CONFIRMED", { override: { reason: overrideReason.trim() } }))} className="justify-self-start">{t("forceConfirm")}</Button>
            </div>
          )}
          {cancelling && (
            <div className="grid gap-2 rounded-xl border border-crimson-600/30 bg-crimson-600/5 p-3">
              <Field label={t("cancelReason")} htmlFor="cancel-reason"><Input id="cancel-reason" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setCancelling(false)}>×</Button>
                <Button size="sm" loading={busy === "cancel"} onClick={() => run("cancel", () => transition("CANCELLED", reason.trim() ? { reason: reason.trim() } : {}))}>{t("cancelBooking")}</Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Driver */}
      {serviceType === "WITH_DRIVER" && active && (
        <div className="grid gap-2">
          <h3 className="font-display text-base font-bold text-navy-900">{t("assignDriver")}</h3>
          <div className="flex flex-wrap gap-2">
            <Select aria-label={t("assignDriver")} value={driver} onChange={(e) => setDriver(e.target.value)} className="w-64">
              <option value="">{t("noDriver")}</option>
              {drivers.map((d) => <option key={d.userId} value={d.userId}>{d.name}</option>)}
            </Select>
            <Button size="sm" variant="outline" disabled={driver === (driverId ?? "")} loading={busy === "driver"} onClick={() => run("driver", () => api(`/api/bookings/${bookingId}/driver`, { body: { driverId: driver || null } }))}>
              <UserRoundCheck className="size-4" aria-hidden />{t("saveDriver")}
            </Button>
          </div>
        </div>
      )}

      {error && <Alert tone="danger">{error}</Alert>}
    </div>
  );
}
