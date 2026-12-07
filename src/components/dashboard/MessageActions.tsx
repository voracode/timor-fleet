"use client";

import { Check, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Alert, Button } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { useApiError } from "@/lib/use-api-error";

/** Mark one contact message handled, or reopen it. */
export function MessageActions({ id, handled }: { id: string; handled: boolean }) {
  const t = useTranslations("Admin.messages");
  const describe = useApiError();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/admin/messages/${id}`, { body: { handled: !handled } });
      router.refresh();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-2">
      <Button type="button" size="sm" variant={handled ? "outline" : "dark"} loading={busy} onClick={toggle}>
        {handled ? <RotateCcw className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
        {handled ? t("reopen") : t("markHandled")}
      </Button>
      {error && <Alert tone="danger">{error}</Alert>}
    </div>
  );
}
