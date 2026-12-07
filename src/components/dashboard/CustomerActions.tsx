"use client";

import { Ban, Check, ShieldOff, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Alert, Button, Field, Input } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { useApiError } from "@/lib/use-api-error";
import { FileLink } from "./FileLink";

/** KYC review (approve / reject) and blacklist controls for one customer. */
export function CustomerActions({
  customerId,
  idKey,
  licenceKey,
  isVerified,
  isBlacklisted,
  blacklistReason,
}: {
  customerId: string;
  idKey: string | null;
  licenceKey: string | null;
  isVerified: boolean;
  isBlacklisted: boolean;
  blacklistReason: string | null;
}) {
  const t = useTranslations("Admin.customers");
  const describe = useApiError();
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [blacklisting, setBlacklisting] = useState(false);
  const [text, setText] = useState("");

  async function run(name: string, path: string, body: unknown) {
    setBusy(name);
    setError(null);
    try {
      await api(path, { body });
      setRejecting(false);
      setBlacklisting(false);
      setText("");
      router.refresh();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(null);
    }
  }

  const hasDocs = Boolean(idKey && licenceKey);

  return (
    <div className="grid gap-4">
      {hasDocs && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{t("idDocument")}</p><FileLink fileKey={idKey!} label={t("viewDocuments")} /></div>
          <div><p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{t("licence")}</p><FileLink fileKey={licenceKey!} label={t("viewDocuments")} /></div>
        </div>
      )}

      {error && <Alert tone="danger">{error}</Alert>}

      {hasDocs && !isVerified && !isBlacklisted && !rejecting && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" loading={busy === "approve"} onClick={() => run("approve", `/api/admin/customers/${customerId}/kyc`, { approve: true })}>
            <Check className="size-4" aria-hidden />{t("approve")}
          </Button>
          <Button size="sm" variant="outline" onClick={() => setRejecting(true)}><X className="size-4" aria-hidden />{t("reject")}</Button>
        </div>
      )}
      {rejecting && (
        <div className="grid gap-2 rounded-xl border border-line p-3">
          <Field label={t("rejectNote")} htmlFor={`rej-${customerId}`}>
            <Input id={`rej-${customerId}`} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setRejecting(false)}>×</Button>
            <Button size="sm" variant="danger" loading={busy === "reject"} onClick={() => run("reject", `/api/admin/customers/${customerId}/kyc`, { approve: false, ...(text.trim() ? { note: text.trim() } : {}) })}>{t("reject")}</Button>
          </div>
        </div>
      )}

      {isBlacklisted ? (
        <div className="grid gap-2 rounded-xl bg-rose-50 p-3 text-sm">
          <p className="flex items-center gap-2 font-semibold text-rose-800"><Ban className="size-4" aria-hidden />{t("blacklisted")}</p>
          {blacklistReason && <p className="text-rose-900">{blacklistReason}</p>}
          <Button size="sm" variant="outline" loading={busy === "unban"} onClick={() => run("unban", `/api/admin/customers/${customerId}/blacklist`, { blacklisted: false })} className="justify-self-start">
            <ShieldOff className="size-4" aria-hidden />{t("unblacklist")}
          </Button>
        </div>
      ) : blacklisting ? (
        <div className="grid gap-2 rounded-xl border border-crimson-600/30 bg-crimson-600/5 p-3">
          <Field label={t("blacklistReason")} htmlFor={`bl-${customerId}`}>
            <Input id={`bl-${customerId}`} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
          </Field>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" onClick={() => setBlacklisting(false)}>×</Button>
            <Button size="sm" loading={busy === "ban"} disabled={text.trim().length < 5} onClick={() => run("ban", `/api/admin/customers/${customerId}/blacklist`, { blacklisted: true, reason: text.trim() })}>{t("confirm")}</Button>
          </div>
        </div>
      ) : (
        <Button size="sm" variant="danger" onClick={() => { setBlacklisting(true); setText(""); }} className="justify-self-start"><Ban className="size-4" aria-hidden />{t("blacklist")}</Button>
      )}
    </div>
  );
}
