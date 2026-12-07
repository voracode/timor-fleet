import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LocaleSwitcher } from "@/components/layout/LocaleSwitcher";
import { SignOutButton } from "@/components/site/SignOutButton";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { requireDriver } from "@/server/auth/guards";

/** Mobile-first shell for drivers: one narrow column, big touch targets. */
export default async function DriverLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await requireDriver(locale, "/driver");
  const t = await getTranslations("Nav");

  return (
    <div className="min-h-screen bg-surface">
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between gap-3 px-4">
          <Link href="/driver"><Image src="/brand/logo-full.png" alt="Timor Fleet" width={1591} height={242} className="h-7 w-auto" priority /></Link>
          <div className="flex items-center gap-1">
            <LocaleSwitcher />
            <SignOutButton label={t("signOut")} />
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 py-5">{children}</main>
    </div>
  );
}
