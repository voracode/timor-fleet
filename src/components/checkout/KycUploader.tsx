"use client";

import { CheckCircle2, ImagePlus, ShieldCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { Alert, Button, Field, Input, cn } from "@/components/ui";
import { api, putToStorage } from "@/lib/api-client";
import { ImageError, KYC_WATERMARK_TEXT, formatBytes, prepareImageForUpload, type PreparedImage } from "@/lib/image/prepare-upload";
import { useApiError } from "@/lib/use-api-error";

type Slot = {
  status: "empty" | "processing" | "ready" | "uploading" | "uploaded";
  prepared?: PreparedImage;
  previewUrl?: string;
  key?: string;
  error?: string;
};

const MAX_BYTES = 2.8 * 1024 * 1024; // under the server's 3 MB cap for KYC images

/**
 * Collects the ID number plus ID and driver's-licence photos. Each photo is decoded, downscaled, watermarked
 * ("For Timor Fleet Rental Verification Only") and re-encoded IN THE BROWSER — the customer sees the exact
 * watermarked image that will be uploaded — then sent straight to private storage with a pre-signed URL.
 */
export function KycUploader({ onSaved }: { onSaved: () => void }) {
  const t = useTranslations("Checkout");
  const describe = useApiError();
  const id = useId();
  const [idNumber, setIdNumber] = useState("");
  const [slots, setSlots] = useState<{ id: Slot; licence: Slot }>({ id: { status: "empty" }, licence: { status: "empty" } });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previews = useRef<string[]>([]);

  useEffect(() => () => previews.current.forEach(URL.revokeObjectURL), []);

  const patch = (which: "id" | "licence", s: Partial<Slot>) => setSlots((cur) => ({ ...cur, [which]: { ...cur[which], ...s } }));

  async function pick(which: "id" | "licence", file: File | undefined) {
    if (!file) return;
    patch(which, { status: "processing", error: undefined, key: undefined });
    try {
      const prepared = await prepareImageForUpload(file, { maxBytes: MAX_BYTES, maxEdge: 1600, watermark: KYC_WATERMARK_TEXT });
      const previewUrl = URL.createObjectURL(prepared.blob);
      previews.current.push(previewUrl);
      patch(which, { status: "ready", prepared, previewUrl });
    } catch (err) {
      const code = err instanceof ImageError ? err.code : "DECODE_FAILED";
      patch(which, { status: "empty", prepared: undefined, previewUrl: undefined, error: code === "NOT_AN_IMAGE" ? t("photoInvalid") : code === "TOO_LARGE_INPUT" ? t("photoTooLarge") : t("photoFailed") });
    }
  }

  async function upload(which: "id" | "licence"): Promise<string> {
    const slot = slots[which];
    if (slot.key) return slot.key;
    const blob = slot.prepared!.blob;
    patch(which, { status: "uploading" });
    const presigned = await api<{ key: string; url: string; method: string; headers: Record<string, string> }>("/api/uploads/presign", {
      body: { purpose: which === "id" ? "KYC_ID" : "KYC_LICENSE", contentType: blob.type, size: blob.size },
    });
    await putToStorage(presigned, blob);
    patch(which, { status: "uploaded", key: presigned.key });
    return presigned.key;
  }

  async function save() {
    if (!idNumber.trim() || !slots.id.prepared || !slots.licence.prepared) return setError(t("needBoth"));
    setBusy(true);
    setError(null);
    try {
      const ktpObjectKey = await upload("id");
      const simObjectKey = await upload("licence");
      await api("/api/me/kyc", { body: { idNumber: idNumber.trim(), ktpObjectKey, simObjectKey } });
      onSaved();
    } catch (err) {
      // Let the customer retry; already-uploaded files are not uploaded twice.
      setSlots((cur) => ({ id: { ...cur.id, status: cur.id.key ? "uploaded" : cur.id.prepared ? "ready" : "empty" }, licence: { ...cur.licence, status: cur.licence.key ? "uploaded" : cur.licence.prepared ? "ready" : "empty" } }));
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  const photo = (which: "id" | "licence", label: string) => {
    const s = slots[which];
    const inputId = `${id}-${which}`;
    return (
      <div>
        <p className="mb-1.5 text-sm font-semibold text-navy-900">{label}</p>
        <label
          htmlFor={inputId}
          className={cn(
            "group relative flex min-h-44 cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed bg-surface p-3 text-center transition-colors",
            s.status === "uploaded" ? "border-emerald-400 bg-emerald-50" : "border-slate-300 hover:border-navy-900",
          )}
        >
          {s.previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- local blob preview, nothing to optimise
            <img src={s.previewUrl} alt={label} className="max-h-56 w-full rounded-lg object-contain" />
          ) : (
            <span className="flex flex-col items-center gap-2 text-sm text-muted">
              <ImagePlus className="size-8 text-slate-400" aria-hidden />
              {s.status === "processing" ? t("processing") : t("choosePhoto")}
            </span>
          )}
          <input id={inputId} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { void pick(which, e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <div className="mt-1.5 flex min-h-5 items-center justify-between gap-2 text-xs">
          <span className="text-muted">
            {s.prepared && `${t("compressedTo", { size: formatBytes(s.prepared.blob.size) })} (${t("originalSize", { size: formatBytes(s.prepared.originalBytes) })})`}
          </span>
          {s.status === "uploaded" && (
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700"><CheckCircle2 className="size-4" aria-hidden />{t("uploaded")}</span>
          )}
          {s.status === "uploading" && <span className="font-semibold text-navy-900">{t("uploading")}</span>}
          {s.previewUrl && s.status !== "uploading" && s.status !== "uploaded" && (
            <label htmlFor={inputId} className="cursor-pointer font-semibold text-crimson-700 hover:underline">{t("replacePhoto")}</label>
          )}
        </div>
        {s.error && <p role="alert" className="mt-1 text-xs font-medium text-crimson-700">{s.error}</p>}
      </div>
    );
  };

  return (
    <section aria-labelledby={`${id}-title`} className="grid gap-5">
      <div>
        <h2 id={`${id}-title`} className="flex items-center gap-2 font-display text-xl font-bold text-navy-900">
          <ShieldCheck className="size-5 text-crimson-600" aria-hidden />
          {t("kycTitle")}
        </h2>
        <p className="mt-1 text-sm text-muted">{t("kycIntro")}</p>
      </div>
      <Field label={t("idNumber")} hint={t("idNumberHint")} htmlFor={`${id}-num`}>
        <Input id={`${id}-num`} value={idNumber} onChange={(e) => setIdNumber(e.target.value)} autoComplete="off" inputMode="text" maxLength={40} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-2">
        {photo("id", t("idPhoto"))}
        {photo("licence", t("licencePhoto"))}
      </div>
      <p className="text-xs text-muted">{t("watermarkNote")}</p>
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="button" onClick={save} loading={busy} disabled={slots.id.status === "processing" || slots.licence.status === "processing"} className="justify-self-start">
        {t("saveDocuments")}
      </Button>
    </section>
  );
}
