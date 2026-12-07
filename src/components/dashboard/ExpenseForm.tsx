"use client";

import { Camera, CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { ImageError, prepareImageForUpload } from "@/lib/image/prepare-upload";
import { uploadViaPresign } from "@/lib/upload";
import { useApiError } from "@/lib/use-api-error";

const CATEGORIES = ["FUEL", "TOLL", "PARKING", "CLEANING", "OTHER"] as const;

/** Driver logs fuel / toll / parking with a photo of the receipt. */
export function ExpenseForm({ trips }: { trips: Array<{ id: string; label: string }> }) {
  const t = useTranslations("Driver");
  const te = useTranslations("Enums.expenseCategory");
  const tc = useTranslations("Checkout");
  const describe = useApiError();
  const router = useRouter();
  const id = useId();
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>("FUEL");
  const [amount, setAmount] = useState("");
  const [trip, setTrip] = useState(trips[0]?.id ?? "");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      let receiptKey: string | undefined;
      if (receipt) {
        const prepared = await prepareImageForUpload(receipt, { maxBytes: 4.5 * 1024 * 1024, maxEdge: 1600, watermark: null });
        receiptKey = await uploadViaPresign({ purpose: "EXPENSE_RECEIPT", blob: prepared.blob });
      }
      await api("/api/expenses", { body: { category, amount: amount.trim(), bookingId: trip || undefined, receiptKey } });
      setAmount("");
      setReceipt(null);
      setSaved(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof ImageError ? tc("photoFailed") : describe(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("category")} htmlFor={`${id}-cat`}>
          <Select id={`${id}-cat`} value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{te(c)}</option>)}
          </Select>
        </Field>
        <Field label={t("amount")} htmlFor={`${id}-amt`}>
          <Input id={`${id}-amt`} inputMode="decimal" required pattern="^\d{1,5}(\.\d{1,2})?$" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
      </div>
      {trips.length > 0 && (
        <Field label={t("trip")} htmlFor={`${id}-trip`}>
          <Select id={`${id}-trip`} value={trip} onChange={(e) => setTrip(e.target.value)}>
            {trips.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
          </Select>
        </Field>
      )}
      <label className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-slate-300 px-4 py-3 text-sm hover:border-navy-900">
        <Camera className="size-5 text-slate-400" aria-hidden />
        <span className="truncate">{receipt ? receipt.name : t("receipt")}</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
      </label>
      {error && <Alert tone="danger">{error}</Alert>}
      {saved && <Alert tone="success" className="flex items-center gap-2"><CheckCircle2 className="size-5" aria-hidden />{t("saved")}</Alert>}
      <Button type="submit" size="lg" loading={busy} disabled={trips.length === 0}>{t("save")}</Button>
    </form>
  );
}
