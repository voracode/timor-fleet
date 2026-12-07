import { ArrowRight, Coins, Headset, Wrench } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/site/motion/Reveal";
import { Ridges } from "@/components/site/motion/Ridges";
import { ButtonLink, Container } from "@/components/ui";
import { toLocale } from "@/i18n/routing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Pages" });
  return { title: t("aboutTitle") };
}

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations("Pages");
  const points = [
    { icon: Wrench, body: t("aboutBody1") },
    { icon: Coins, body: t("aboutBody2") },
    { icon: Headset, body: t("aboutBody3") },
  ];
  return (
    <>
      <section className="relative isolate overflow-clip bg-gradient-to-b from-gold-500/[0.12] via-ivory to-ivory">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[70%] text-navy-900/[0.08]">
          <Ridges layer={2} className="size-full" />
        </div>
        <Container className="pb-24 pt-14 md:pb-32 md:pt-20">
          <Reveal className="max-w-3xl">
            <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-gold-700">
              <span aria-hidden className="h-px w-10 bg-gold-500" />
              Timor Fleet
            </p>
            <h1 className="display mt-6 text-balance text-5xl text-navy-900 md:text-6xl">{t("aboutTitle")}</h1>
            <p className="mt-6 text-balance font-display text-2xl text-crimson-600 md:text-3xl">{t("aboutLead")}</p>
          </Reveal>
        </Container>
      </section>

      <Container className="-mt-10 md:-mt-14">
        <ul className="grid gap-5 md:grid-cols-3">
          {points.map(({ icon: Icon, body }, i) => (
            <Reveal as="li" key={i} delay={i} className="rounded-3xl border border-navy-900/10 bg-white p-8">
              <span className="flex size-12 items-center justify-center rounded-full border border-gold-500/50 bg-gold-500/10 text-gold-700">
                <Icon className="size-5" aria-hidden />
              </span>
              <p className="mt-6 text-lg leading-relaxed text-slate-700">{body}</p>
            </Reveal>
          ))}
        </ul>
        <Reveal className="mt-12 flex justify-center">
          <ButtonLink href="/vehicles" size="lg">
            {t("dealsCta")}
            <ArrowRight className="size-4" aria-hidden />
          </ButtonLink>
        </Reveal>
      </Container>
    </>
  );
}
