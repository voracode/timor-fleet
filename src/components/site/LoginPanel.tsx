"use client";

import { AuthForm } from "@/components/checkout/AuthForm";
import { Card } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";

/** Where to go after signing in. Only same-site paths are honoured (no open redirect). */
export function safeNext(next: string | undefined, fallback = "/account"): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : fallback;
}

export function LoginPanel({ next }: { next: string }) {
  const router = useRouter();
  return (
    <Card className="mx-auto w-full max-w-md p-6 sm:p-8">
      <AuthForm
        onSuccess={() => {
          router.push(next);
          router.refresh();
        }}
      />
    </Card>
  );
}
