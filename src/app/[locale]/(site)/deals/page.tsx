import { ArrowRight, Tag } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/site/motion/Reveal";
import { ButtonLink, Container } from "@/components/ui";
import { toLocale } from "@/i18n/routing";
import { RENTAL_POLICY } from "@/server/services/pricing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Pages" });
  return { title: t("dealsTitle") };
}

export default async function DealsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations();
  const hours = RENTAL_POLICY.freeCancellationHoursBeforePickup;
  return (
    <Container className="max-w-3xl py-14 text-center md:py-20">
      <Reveal>
        <span className="mx-auto flex size-14 items-center justify-center rounded-full border border-gold-500/50 bg-gold-500/10 text-gold-700">
          <Tag className="size-6" aria-hidden />
        </span>
        <h1 className="display mt-6 text-5xl text-navy-900 md:text-6xl">{t("Pages.dealsTitle")}</h1>
        <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-slate-700">{t("Pages.dealsEmpty")}</p>
      </Reveal>

      {/* There are no discount codes yet, so show the standing benefit every booking already has. */}
      <Reveal delay={1} className="mt-12">
        <div className="grid items-center gap-8 rounded-[2rem] border border-gold-500/30 bg-gradient-to-br from-gold-500/20 via-gold-500/[0.08] to-white p-8 text-left sm:grid-cols-[1.5fr_1fr] sm:p-10">
          <div>
            <h2 className="font-display text-2xl text-navy-900 sm:text-3xl">{t("Home.dealsTitle")}</h2>
            <p className="mt-3 leading-relaxed text-slate-700">{t("Home.dealsBody", { hours })}</p>
          </div>
          <div className="mx-auto -rotate-3 rounded-2xl border-2 border-dashed border-navy-900/50 bg-navy-900 px-8 py-6 text-center text-white">
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-gold-500">{t("Home.dealsStamp")}</p>
            <p className="display mt-2 text-6xl text-white">
              {hours}
              <span className="ml-1 text-3xl text-gold-500">h</span>
            </p>
          </div>
        </div>
        <ButtonLink href="/vehicles" size="lg" className="mt-10">
          {t("Pages.dealsCta")}
          <ArrowRight className="size-4" aria-hidden />
        </ButtonLink>
      </Reveal>
    </Container>
  );
}
