"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Alert, Button } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { useApiError } from "@/lib/use-api-error";

/** One big thumb-friendly button for the driver's next trip step (En Route → Picked Up → Completed). */
export function TripButton({ bookingId, next }: { bookingId: string; next: "EN_ROUTE" | "PICKED_UP" | "COMPLETED" }) {
  const t = useTranslations("Driver.start");
  const describe = useApiError();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="grid gap-2">
      <Button
        size="lg"
        className="h-14 w-full text-base"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await api(`/api/bookings/${bookingId}/trip-status`, { body: { to: next } });
            router.refresh();
          } catch (err) {
            setError(describe(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        {t(next)}
      </Button>
      {error && <Alert tone="danger">{error}</Alert>}
    </div>
  );
}
