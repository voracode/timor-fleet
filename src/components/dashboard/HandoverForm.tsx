"use client";

import { Camera, CheckCircle2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { Alert, Button, Field, Input, Select, cn } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { overtimeHours } from "@/lib/datetime/dili";
import { ImageError, formatBytes, prepareImageForUpload, type PreparedImage } from "@/lib/image/prepare-upload";
import { fromCents, formatUSD, multiplyCents, toCents } from "@/lib/money";
import { uploadViaPresign } from "@/lib/upload";
import { useApiError } from "@/lib/use-api-error";
import { SignaturePad, type SignaturePadHandle } from "./SignaturePad";

const FUEL = ["EMPTY", "QUARTER", "HALF", "THREE_QUARTERS", "FULL"] as const;
const CHECKLIST = ["stnk", "spareTire", "jack", "firstAidKit"] as const;

type Photo = { id: string; prepared: PreparedImage; url: string };
type Result = { bookingStatus: string; overtime?: { hours: number; fee: string; waived: boolean } };

/**
 * Check-out / check-in handover: odometer, fuel level, equipment checklist, body-condition photos and the customer's
 * e-signature on the rental agreement. Saving also starts (check-out) or closes (check-in, with overtime) the rental.
 */
export function HandoverForm({
  bookingId,
  type,
  baseOdometer,
  scheduledEnd,
  overtimeRatePerHour,
  graceMinutes,
  canOverride,
}: {
  bookingId: string;
  type: "CHECK_OUT" | "CHECK_IN";
  baseOdometer: number;
  scheduledEnd: string;
  overtimeRatePerHour: string;
  graceMinutes: number;
  canOverride: boolean;
}) {
  const t = useTranslations("Admin.handover");
  const describe = useApiError();
  const router = useRouter();
  const id = useId();
  const pad = useRef<SignaturePadHandle>(null);

  const [odometer, setOdometer] = useState(String(baseOdometer));
  const [fuel, setFuel] = useState<(typeof FUEL)[number]>(type === "CHECK_OUT" ? "FULL" : "HALF");
  const [checks, setChecks] = useState<Record<string, boolean>>({ stnk: true, spareTire: true, jack: true, firstAidKit: true });
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [waive, setWaive] = useState(false);
  const [waiveReason, setWaiveReason] = useState("");
  const [override, setOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const lateHours = type === "CHECK_IN" ? overtimeHours(new Date(scheduledEnd), new Date(), graceMinutes) : 0;
  const lateFee = fromCents(multiplyCents(toCents(overtimeRatePerHour), lateHours));

  async function addPhotos(files: FileList | null) {
    if (!files) return;
    for (const file of Array.from(files).slice(0, 12 - photos.length)) {
      try {
        const prepared = await prepareImageForUpload(file, { maxBytes: 4.5 * 1024 * 1024, maxEdge: 1600, watermark: null });
        setPhotos((p) => [...p, { id: crypto.randomUUID(), prepared, url: URL.createObjectURL(prepared.blob) }]);
      } catch (err) {
        if (!(err instanceof ImageError)) throw err;
      }
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!pad.current || pad.current.isEmpty()) return setError(t("signatureRequired"));
    setBusy(true);
    try {
      const signatureKey = await uploadViaPresign({ purpose: "SIGNATURE", blob: await pad.current.toBlob(), bookingId });
      const photoKeys: string[] = [];
      for (const p of photos) photoKeys.push(await uploadViaPresign({ purpose: "HANDOVER_PHOTO", blob: p.prepared.blob, bookingId }));

      const res = await api<Result>(`/api/bookings/${bookingId}/handover`, {
        body: {
          type,
          odometer: Number(odometer),
          fuelLevel: fuel,
          checklist: checks,
          photoKeys,
          signatureKey,
          advance: true,
          ...(waive && waiveReason.trim() ? { waiveOvertime: { reason: waiveReason.trim() } } : {}),
          ...(override && overrideReason.trim() ? { override: { reason: overrideReason.trim() } } : {}),
        },
      });
      setResult(res);
      router.refresh();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <Alert tone="success" className="grid gap-1">
        <p className="flex items-center gap-2 font-semibold"><CheckCircle2 className="size-5" aria-hidden />{t("saved")}</p>
        {result.overtime && result.overtime.hours > 0 && <p>{t("overtimeResult", { hours: result.overtime.hours, fee: formatUSD(result.overtime.fee) })}{result.overtime.waived ? " ✓" : ""}</p>}
      </Alert>
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <h3 className="font-display text-lg font-bold text-navy-900">{type === "CHECK_OUT" ? t("checkOutTitle") : t("checkInTitle")}</h3>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("odometer")} htmlFor={`${id}-odo`}>
          <Input id={`${id}-odo`} type="number" inputMode="numeric" min={baseOdometer} max={2000000} step={1} required value={odometer} onChange={(e) => setOdometer(e.target.value)} />
        </Field>
        <Field label={t("fuel")} htmlFor={`${id}-fuel`}>
          <Select id={`${id}-fuel`} value={fuel} onChange={(e) => setFuel(e.target.value as typeof fuel)}>
            {FUEL.map((f) => <FuelOption key={f} value={f} />)}
          </Select>
        </Field>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-navy-900">{t("checklist")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {CHECKLIST.map((k) => (
            <label key={k} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 text-sm font-medium", checks[k] ? "border-emerald-300 bg-emerald-50" : "border-rose-300 bg-rose-50")}>
              <input type="checkbox" className="size-5 accent-emerald-600" checked={checks[k]} onChange={(e) => setChecks((c) => ({ ...c, [k]: e.target.checked }))} />
              {t(k)}
            </label>
          ))}
        </div>
      </fieldset>

      <div>
        <p className="mb-2 text-sm font-semibold text-navy-900">{t("photos")} <span className="font-normal text-muted">· {t("photosCount", { count: photos.length })}</span></p>
        <div className="flex flex-wrap gap-2">
          {photos.map((p) => (
            <div key={p.id} className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- local blob preview */}
              <img src={p.url} alt="" className="size-20 rounded-lg object-cover ring-1 ring-line" title={formatBytes(p.prepared.blob.size)} />
              <button type="button" aria-label="Remove" onClick={() => setPhotos((all) => all.filter((x) => x.id !== p.id))} className="absolute -right-1.5 -top-1.5 flex size-5 items-center justify-center rounded-full bg-navy-900 text-white"><X className="size-3" aria-hidden /></button>
            </div>
          ))}
          {photos.length < 12 && (
            <label className="flex size-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 text-xs text-muted hover:border-navy-900">
              <Camera className="size-5" aria-hidden />
              {t("addPhotos")}
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple capture="environment" className="sr-only" onChange={(e) => { void addPhotos(e.target.files); e.target.value = ""; }} />
            </label>
          )}
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-semibold text-navy-900">{t("signature")}</p>
        <SignaturePad ref={pad} placeholder={t("signHere")} clearLabel={t("clear")} />
        <p className="mt-1 text-xs text-muted">{t("agreement")}</p>
      </div>

      {type === "CHECK_IN" && lateHours > 0 && (
        <div className="grid gap-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">{t("overtimeResult", { hours: lateHours, fee: formatUSD(lateFee) })}</p>
          {canOverride && (
            <>
              <label className="flex items-center gap-2"><input type="checkbox" className="size-4" checked={waive} onChange={(e) => setWaive(e.target.checked)} />{t("waiveOvertime")}</label>
              {waive && <Input aria-label={t("waiveReason")} placeholder={t("waiveReason")} value={waiveReason} minLength={5} maxLength={500} onChange={(e) => setWaiveReason(e.target.value)} />}
            </>
          )}
        </div>
      )}

      {canOverride && (
        <div className="grid gap-2 text-sm">
          <label className="flex items-center gap-2 text-muted"><input type="checkbox" className="size-4" checked={override} onChange={(e) => setOverride(e.target.checked)} />{t("overrideDeposit")}</label>
          {override && <Input aria-label={t("overrideReason")} placeholder={t("overrideReason")} value={overrideReason} minLength={5} maxLength={500} onChange={(e) => setOverrideReason(e.target.value)} />}
        </div>
      )}

      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" size="lg" loading={busy} className="justify-self-start">
        {type === "CHECK_OUT" ? t("submitCheckOut") : t("submitCheckIn")}
      </Button>
    </form>
  );
}

function FuelOption({ value }: { value: (typeof FUEL)[number] }) {
  const t = useTranslations("Enums.fuelLevel");
  return <option value={value}>{t(value)}</option>;
}
