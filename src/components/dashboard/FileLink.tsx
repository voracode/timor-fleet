"use client";

import { Eye, EyeOff, FileText } from "lucide-react";
import { useState } from "react";
import { Alert, Button } from "@/components/ui";
import { api } from "@/lib/api-client";
import { useApiError } from "@/lib/use-api-error";

/**
 * Show a private file (KYC document, receipt, signature…) on demand. Fetches a 5-minute signed URL only when
 * clicked — URLs are never rendered into the page up front — and previews images inline. Staff reads of KYC
 * documents are audited server-side.
 */
export function FileLink({ fileKey, label }: { fileKey: string; label: string }) {
  const describe = useApiError();
  const [url, setUrl] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isPdf = fileKey.endsWith(".pdf");

  async function toggle() {
    if (open) return setOpen(false);
    setError(null);
    if (!url) {
      setBusy(true);
      try {
        setUrl((await api<{ url: string }>("/api/files/url", { body: { key: fileKey } })).url);
      } catch (err) {
        setError(describe(err));
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    setOpen(true);
  }

  return (
    <div className="grid gap-2">
      <Button type="button" variant="outline" size="sm" onClick={toggle} loading={busy} className="justify-self-start">
        {isPdf ? <FileText className="size-4" aria-hidden /> : open ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
        {label}
      </Button>
      {error && <Alert tone="danger">{error}</Alert>}
      {open && url &&
        (isPdf ? (
          <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm font-semibold text-crimson-700 underline">{label}</a>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL; not suitable for the image optimiser
          <img src={url} alt={label} className="max-h-96 w-full max-w-md rounded-xl border border-line bg-white object-contain" />
        ))}
    </div>
  );
}
