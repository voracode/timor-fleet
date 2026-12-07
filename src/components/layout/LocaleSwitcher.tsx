"use client";

import { useLocale, useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { Link, usePathname } from "@/i18n/navigation";
import { localeNames, locales } from "@/i18n/routing";
import { Flag } from "./Flags";

/** Country flags for EN / TET / PT / ID — keeps the visitor on the same page, with the same search (dates, filters), when switching language. */
export function LocaleSwitcher() {
  const current = useLocale();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const t = useTranslations("Nav");
  const query = Object.fromEntries(searchParams.entries());

  return (
    <nav aria-label={t("language")} className="flex items-center gap-1.5">
      {locales.map((locale) => {
        const active = locale === current;
        return (
          <Link
            key={locale}
            href={{ pathname, query }}
            locale={locale}
            hrefLang={locale}
            title={localeNames[locale]}
            aria-label={localeNames[locale]}
            aria-current={active ? "true" : undefined}
            className={`flex size-9 items-center justify-center rounded-full transition-opacity focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-navy-900 ${
              active ? "bg-white ring-2 ring-gold-500" : "opacity-60 hover:opacity-100"
            }`}
          >
            <Flag locale={locale} className="h-4 w-6 rounded-[3px] ring-1 ring-black/15" />
          </Link>
        );
      })}
    </nav>
  );
}
