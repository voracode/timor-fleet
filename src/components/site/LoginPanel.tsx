"use client";

import { AuthForm } from "@/components/checkout/AuthForm";
import { Card } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";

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
