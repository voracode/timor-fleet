import { hasLocale, useLocale, useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { use } from "react";
import { LocaleSwitcher } from "@/components/layout/LocaleSwitcher";
import { routing } from "@/i18n/routing";
import { formatDateTime } from "@/lib/datetime/format";
import { formatUSDRate } from "@/lib/money";

type Props = { params: Promise<{ locale: string }> };

/**
 * PHASE 2 PLACEHOLDER — proves i18n, USD formatting and Asia/Dili time end to end.
 * The real Home page (navbar, hero, quick search, catalog, trust bar) is built in Phase 4.
 */
export default function HomePage({ params }: Props) {
  const { locale: routeLocale } = use(params);
  if (!hasLocale(routing.locales, routeLocale)) notFound();
  setRequestLocale(routeLocale);

  const locale = useLocale();
  const t = useTranslations();

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 px-6 py-16">
      <LocaleSwitcher />
      <h1 className="font-display text-4xl font-extrabold text-navy-900">{t("Hero.title")}</h1>
      <p className="text-lg text-muted">{t("Brand.tagline")}</p>
      <dl className="grid gap-2 rounded-xl border border-line bg-surface p-5 text-sm">
        <div className="flex justify-between">
          <dt>{t("Enums.vehicleCategory.SUV.name")}</dt>
          <dd className="font-semibold text-crimson-600">{formatUSDRate("45", t("Units.perDay"))}</dd>
        </div>
        <div className="flex justify-between">
          <dt>{t("Enums.vehicleCategory.ECONOMY.name")}</dt>
          <dd className="font-semibold text-crimson-600">{formatUSDRate("25", t("Units.perDay"))}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Asia/Dili</dt>
          <dd>{formatDateTime(new Date(), locale, "longDateTime")}</dd>
        </div>
      </dl>
    </main>
  );
}
