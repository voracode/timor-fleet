"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { api } from "@/lib/api-client";
import { Button } from "@/components/ui";

export function SignOutButton({ label }: { label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api("/api/auth/logout", { method: "POST", body: {} });
        } finally {
          router.push("/");
          router.refresh();
          setBusy(false);
        }
      }}
    >
      {label}
    </Button>
  );
}
