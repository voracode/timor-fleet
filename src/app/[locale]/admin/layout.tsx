import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AdminNav } from "@/components/dashboard/AdminNav";
import { LocaleSwitcher } from "@/components/layout/LocaleSwitcher";
import { SignOutButton } from "@/components/site/SignOutButton";
import { Badge } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { requireStaff } from "@/server/auth/guards";

export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const user = await requireStaff(locale, "/admin");
  const t = await getTranslations();

  return (
    <div className="min-h-screen bg-surface">
      <header className="sticky top-0 z-30 border-b border-line bg-white print:hidden">
        <div className="mx-auto flex h-14 max-w-[1500px] items-center justify-between gap-4 px-4">
          <div className="flex items-center gap-3">
            <Link href="/admin" aria-label={t("Admin.nav.title")}>
              <Image src="/brand/logo-full.png" alt="Timor Fleet" width={1591} height={242} className="h-8 w-auto" priority />
            </Link>
            <Badge tone="gold" className="hidden sm:inline-flex">{t("Admin.nav.title")}</Badge>
          </div>
          <div className="flex items-center gap-3">
            <LocaleSwitcher />
            <span className="hidden text-sm font-semibold text-navy-900 md:inline">{user.name} <span className="font-normal text-muted">· {user.role}</span></span>
            <SignOutButton label={t("Nav.signOut")} />
          </div>
        </div>
      </header>

      <div className="mx-auto grid max-w-[1500px] gap-6 px-4 py-6 lg:grid-cols-[220px_1fr]">
        <aside className="hidden lg:block print:hidden">
          <div className="sticky top-20">
            <AdminNav isOwner={user.role === "OWNER"} />
          </div>
        </aside>
        <div className="lg:hidden print:hidden">
          <AdminNav isOwner={user.role === "OWNER"} orientation="horizontal" />
        </div>
        <main className="min-w-0">{children}</main>
      </div>
    </div>
  );
}
