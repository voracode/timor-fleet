import { ArrowRight } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LocaleSwitcher } from "@/components/layout/LocaleSwitcher";
import { ButtonLink, Container } from "@/components/ui";
import { getCurrentUser } from "@/server/auth/current-user";
import { MobileMenu } from "./MobileMenu";
import { NavLinks } from "./NavLinks";
import { SignOutButton } from "./SignOutButton";

// The logo is the "Home" link, so the bar itself stays short: four destinations and one action.
const NAV = [
  ["/vehicles", "vehicles"],
  ["/deals", "deals"],
  ["/about", "aboutUs"],
  ["/contact", "contact"],
] as const;

/** Sticky, translucent navbar: logo, four links, language, account, one primary action. Server component. */
export async function SiteHeader() {
  const t = await getTranslations("Nav");
  const user = await getCurrentUser();
  const backOffice = user && (user.role === "ADMIN" || user.role === "OWNER") ? "/admin" : user?.role === "DRIVER" ? "/driver" : null;

  return (
    <header className="site-header sticky top-0 z-40 print:hidden">
      <Container className="flex h-[72px] items-center justify-between gap-4">
        <Link href="/" aria-label={t("home")} className="shrink-0">
          <Image src="/brand/logo-full.png" alt="Timor Fleet" width={1591} height={242} sizes="(min-width: 640px) 240px, 200px" priority className="h-8 w-auto mix-blend-multiply sm:h-9" />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-9 xl:flex">
          <NavLinks items={[{ href: "/", label: t("home") }, ...NAV.map(([href, key]) => ({ href, label: t(key) }))]} />
        </nav>

        <div className="flex items-center gap-2 sm:gap-4">
          <div className="hidden sm:block">
            <LocaleSwitcher />
          </div>
          {/* Wrapped in a plain `hidden` div: a `hidden` class on the link itself loses to its own `inline-flex`. */}
          <div className="hidden items-center gap-1 lg:flex">
            {user ? (
              <>
                <Link href={backOffice ?? "/account"} className="nav-link px-2 py-2">
                  {backOffice ? t("dashboard") : t("account")}
                </Link>
                <SignOutButton label={t("signOut")} />
              </>
            ) : (
              <Link href="/login" className="nav-link px-2 py-2">
                {t("signIn")}
              </Link>
            )}
          </div>
          <div className="hidden sm:block">
            <ButtonLink href="/vehicles" variant="dark" size="md">
              {t("bookNow")}
              <ArrowRight className="size-4" aria-hidden />
            </ButtonLink>
          </div>

          <MobileMenu label={t("menu")} closeLabel={t("closeMenu")}>
            <nav className="flex flex-col">
              {[["/", "home"] as const, ...NAV].map(([href, key]) => (
                <Link key={href} href={href} className="border-b border-navy-900/8 py-3 font-display text-xl text-navy-900">
                  {t(key)}
                </Link>
              ))}
            </nav>
            <div className="mt-4 sm:hidden">
              <LocaleSwitcher />
            </div>
            <div className="mt-4 flex flex-col gap-2">
              {user ? (
                <>
                  <ButtonLink href={backOffice ?? "/account"} variant="outline" size="md">
                    {backOffice ? t("dashboard") : t("account")}
                  </ButtonLink>
                  <SignOutButton label={t("signOut")} />
                </>
              ) : (
                <ButtonLink href="/login" variant="outline" size="md">
                  {t("signIn")}
                </ButtonLink>
              )}
              <ButtonLink href="/vehicles" variant="primary" size="md">
                {t("bookNow")}
              </ButtonLink>
            </div>
          </MobileMenu>
        </div>
      </Container>
    </header>
  );
}
