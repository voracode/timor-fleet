"use client";

import { CheckCircle2, Paperclip } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Alert, Button } from "@/components/ui";
import { api, putToStorage } from "@/lib/api-client";
import { ImageError, prepareImageForUpload } from "@/lib/image/prepare-upload";
import { useApiError } from "@/lib/use-api-error";

const MAX_BYTES = 4.5 * 1024 * 1024; // server cap for receipts is 5 MB

/** Bank-transfer receipt: a photo (compressed in the browser, no watermark) or a PDF → private storage → attached to the payment. */
export function ReceiptUploader({ bookingId, paymentId, onSent }: { bookingId: string; paymentId: string; onSent: () => void }) {
  const t = useTranslations("Checkout");
  const describe = useApiError();
  const id = useId();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  async function send() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      let blob: Blob = file;
      if (file.type === "application/pdf") {
        if (file.size > MAX_BYTES) throw Object.assign(new Error("big"), { code: "FILE_TOO_LARGE" });
      } else {
        blob = (await prepareImageForUpload(file, { maxBytes: MAX_BYTES, maxEdge: 2000, watermark: null })).blob;
      }
      const slot = await api<{ key: string; url: string; method: string; headers: Record<string, string> }>("/api/uploads/presign", {
        body: { purpose: "PAYMENT_PROOF", contentType: blob.type, size: blob.size, bookingId },
      });
      await putToStorage(slot, blob);
      await api(`/api/payments/${paymentId}/proof`, { body: { proofObjectKey: slot.key } });
      setSent(true);
      onSent();
    } catch (err) {
      setError(err instanceof ImageError ? t("photoFailed") : describe(err));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Alert tone="success" className="flex items-center gap-2">
        <CheckCircle2 className="size-5 shrink-0" aria-hidden />
        {t("receiptSent")}
      </Alert>
    );
  }

  return (
    <div className="grid gap-3">
      <label htmlFor={id} className="text-sm font-semibold text-navy-900">{t("receiptLabel")}</label>
      <label htmlFor={id} className="flex cursor-pointer items-center gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-surface px-4 py-3 text-sm hover:border-navy-900">
        <Paperclip className="size-5 text-slate-400" aria-hidden />
        <span className="truncate">{file ? file.name : t("choosePhoto")}</span>
        <input id={id} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      </label>
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="button" onClick={send} loading={busy} disabled={!file} className="justify-self-start">
        {busy ? t("uploading") : t("sendReceipt")}
      </Button>
    </div>
  );
}
