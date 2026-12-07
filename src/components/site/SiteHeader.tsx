import { Menu } from "lucide-react";
import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LocaleSwitcher } from "@/components/layout/LocaleSwitcher";
import { ButtonLink, Container } from "@/components/ui";
import { getCurrentUser } from "@/server/auth/current-user";
import { SignOutButton } from "./SignOutButton";

const NAV = [
  ["/", "home"],
  ["/vehicles", "vehicles"],
  ["/about", "aboutUs"],
  ["/deals", "deals"],
  ["/contact", "contact"],
] as const;

/** Sticky top navbar: logo, links, language switcher, account actions, Book Now. Pure server component (no-JS mobile menu). */
export async function SiteHeader() {
  const t = await getTranslations("Nav");
  const user = await getCurrentUser();
  const backOffice = user && (user.role === "ADMIN" || user.role === "OWNER") ? "/admin" : user?.role === "DRIVER" ? "/driver" : null;

  const links = NAV.map(([href, key]) => (
    <Link key={href} href={href} className="whitespace-nowrap rounded-md px-1 py-2 text-sm font-medium text-navy-900 transition-colors hover:text-crimson-600 xl:py-1">
      {t(key)}
    </Link>
  ));

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur print:hidden">
      <Container className="flex h-16 items-center justify-between gap-4">
        <Link href="/" aria-label={t("home")} className="shrink-0">
          <Image src="/brand/logo-full.png" alt="Timor Fleet" width={1591} height={242} priority className="h-8 w-auto sm:h-10" />
        </Link>

        <nav aria-label="Main" className="hidden items-center gap-7 xl:flex">
          {links}
        </nav>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden sm:block">
            <LocaleSwitcher />
          </div>
          {user ? (
            <div className="hidden items-center gap-1 md:flex">
              {backOffice ? (
                <ButtonLink href={backOffice} variant="ghost" size="sm">
                  {t("dashboard")}
                </ButtonLink>
              ) : (
                <ButtonLink href="/account" variant="ghost" size="sm">
                  {t("account")}
                </ButtonLink>
              )}
              <SignOutButton label={t("signOut")} />
            </div>
          ) : (
            <div className="hidden md:block">
              <ButtonLink href="/login" variant="ghost" size="sm">
                {t("signIn")}
              </ButtonLink>
            </div>
          )}
          {/* Wrapped in a plain `hidden` div: a `hidden` class on the link itself loses to its own `inline-flex`. */}
          <div className="hidden sm:block">
            <ButtonLink href="/vehicles" variant="dark" size="sm">
              {t("bookNow")}
            </ButtonLink>
          </div>

          {/* Mobile menu: <details> works without JavaScript. */}
          <details className="group relative xl:hidden">
            <summary className="flex size-10 cursor-pointer list-none items-center justify-center rounded-full border border-line text-navy-900 marker:hidden [&::-webkit-details-marker]:hidden" aria-label={t("menu")}>
              <Menu className="size-5" aria-hidden />
            </summary>
            <div className="absolute right-0 top-12 w-64 rounded-2xl border border-line bg-white p-4 shadow-xl">
              <nav className="flex flex-col gap-1">{links}</nav>
              <div className="my-3 h-px bg-line" />
              <div className="mb-3 sm:hidden">
                <LocaleSwitcher />
              </div>
              <div className="flex flex-col gap-2">
                {user ? (
                  <>
                    <ButtonLink href={backOffice ?? "/account"} variant="outline" size="sm">
                      {backOffice ? t("dashboard") : t("account")}
                    </ButtonLink>
                    <SignOutButton label={t("signOut")} />
                  </>
                ) : (
                  <ButtonLink href="/login" variant="outline" size="sm">
                    {t("signIn")}
                  </ButtonLink>
                )}
                <ButtonLink href="/vehicles" variant="dark" size="sm">
                  {t("bookNow")}
                </ButtonLink>
              </div>
            </div>
          </details>
        </div>
      </Container>
    </header>
  );
}
