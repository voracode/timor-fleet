"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { localeLabels, localeNames, locales } from "@/i18n/routing";

/** EN | TET | PT | ID — keeps the visitor on the same page when switching language. */
export function LocaleSwitcher() {
  const current = useLocale();
  const pathname = usePathname();
  const t = useTranslations("Nav");

  return (
    <nav aria-label={t("language")} className="flex items-center gap-1 text-sm font-medium">
      {locales.map((locale, i) => (
        <span key={locale} className="flex items-center gap-1">
          {i > 0 && <span aria-hidden className="text-line">|</span>}
          <Link
            href={pathname}
            locale={locale}
            hrefLang={locale}
            title={localeNames[locale]}
            aria-current={locale === current ? "true" : undefined}
            className={
              locale === current
                ? "rounded px-1.5 py-0.5 text-crimson-600"
                : "rounded px-1.5 py-0.5 text-muted hover:text-navy-900"
            }
          >
            {localeLabels[locale]}
          </Link>
        </span>
      ))}
    </nav>
  );
}
