import { getTranslations, setRequestLocale } from "next-intl/server";
import { LoginPanel } from "@/components/site/LoginPanel";
import { Container } from "@/components/ui";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { safeNext } from "@/lib/safe-next";
import { getCurrentUser } from "@/server/auth/current-user";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Nav" });
  return { title: t("signIn") };
}

export default async function LoginPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const { next } = await searchParams;

  const user = await getCurrentUser();
  const fallback = user?.role === "ADMIN" || user?.role === "OWNER" ? "/admin" : user?.role === "DRIVER" ? "/driver" : "/account";
  const target = safeNext(next, fallback);
  if (user) redirect({ href: target, locale });

  return (
    <Container className="py-14">
      <LoginPanel next={safeNext(next, "/account")} />
    </Container>
  );
}
