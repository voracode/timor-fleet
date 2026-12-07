"use client";

import { AuthForm } from "@/components/checkout/AuthForm";
import { useRouter } from "@/i18n/navigation";

export function LoginPanel({ next }: { next: string }) {
  const router = useRouter();
  return (
    <AuthForm
      onSuccess={() => {
        router.push(next);
        router.refresh();
      }}
    />
  );
}
