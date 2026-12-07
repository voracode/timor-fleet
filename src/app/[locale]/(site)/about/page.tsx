import { ArrowRight, CalendarCheck, CalendarX, Coins, Headset, Wrench } from "lucide-react";
import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/site/motion/Reveal";
import { Ridges } from "@/components/site/motion/Ridges";
import { Tais } from "@/components/site/motion/Tais";
import { ButtonLink, Container } from "@/components/ui";
import { toLocale } from "@/i18n/routing";
import { RENTAL_POLICY } from "@/server/services/pricing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Pages" });
  return { title: t("aboutTitle") };
}

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations();

  const pillars = [
    { icon: Wrench, title: t("Trust.wellMaintained"), body: t("Pages.aboutBody1") },
    { icon: Coins, title: t("Trust.affordableRates"), body: t("Pages.aboutBody2") },
    { icon: Headset, title: t("Trust.support"), body: t("Pages.aboutBody3") },
  ];
  const promises = [
    { icon: CalendarX, label: t("Home.featFreeCancel") },
    { icon: Coins, label: t("Trust.affordableRates") },
    { icon: CalendarCheck, label: t("Trust.easyBooking") },
    { icon: Headset, label: t("Trust.support") },
  ];

  return (
    <>
      {/* ───────────── Hero: copy on the left, a real fleet photo on the right ───────────── */}
      <section className="relative isolate overflow-clip bg-gradient-to-b from-gold-500/[0.12] via-ivory to-ivory">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div data-parallax="0.05" className="absolute inset-x-0 bottom-0 h-[42%] text-navy-900/[0.08]">
            <Ridges layer={2} className="size-full" />
          </div>
        </div>
        <Container className="pb-28 pt-12 md:pb-36 md:pt-20">
          <div className="grid items-center gap-12 md:grid-cols-[1.05fr_1fr] md:gap-14">
            <Reveal className="relative z-10">
              <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-gold-700">
                <span aria-hidden className="h-px w-10 bg-gold-500" />
                Timor Fleet
              </p>
              <h1 className="display mt-6 text-balance text-5xl text-navy-900 md:text-6xl">{t("Pages.aboutTitle")}</h1>
              <p className="mt-6 max-w-lg text-balance font-display text-2xl leading-snug text-crimson-600 md:text-3xl">{t("Pages.aboutLead")}</p>
              <div className="mt-9 flex flex-wrap gap-3">
                <ButtonLink href="/vehicles" size="lg">
                  {t("Pages.dealsCta")}
                  <ArrowRight className="size-4" aria-hidden />
                </ButtonLink>
                <ButtonLink href="/contact" variant="outline" size="lg">
                  {t("Nav.contact")}
                </ButtonLink>
              </div>
            </Reveal>

            <Reveal delay={2}>
              <div data-parallax="0.06" className="relative mx-auto aspect-[4/3] w-full max-w-lg md:max-w-none">
                {/* Tais pattern field with the gold disc at its centre, centred on the car itself so it stays concentric at every width. */}
                <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[165%] max-w-none -translate-x-1/2 -translate-y-1/2 text-navy-900/[0.16]">
                  <div className="absolute inset-[22%] rounded-full bg-gradient-to-br from-gold-500/45 via-gold-500/[0.12] to-transparent ring-1 ring-gold-500/30" />
                  <Tais className="absolute inset-0" />
                </div>
                {/* Soft ground shadow so the cut-out sits on the road. */}
                <div aria-hidden className="absolute inset-x-[10%] bottom-[8%] h-8 rounded-full bg-navy-900/30 blur-2xl" />
                <Image src="/brand/about-terios-cut.webp" alt="Daihatsu Terios" fill priority sizes="(min-width: 768px) 46vw, 100vw" className="relative object-contain" />
              </div>
            </Reveal>
          </div>
        </Container>
      </section>

      {/* ───────────── Three pillars, overlapping the hero ───────────── */}
      <Container className="relative -mt-16 md:-mt-20">
        <ul className="grid gap-5 md:grid-cols-3">
          {pillars.map(({ icon: Icon, title, body }, i) => (
            <Reveal as="li" key={title} delay={i} className="relative overflow-clip rounded-3xl border border-navy-900/10 bg-white p-8">
              <span aria-hidden className="display absolute right-6 top-3 text-6xl text-navy-900/[0.06]">
                0{i + 1}
              </span>
              <span className="flex size-12 items-center justify-center rounded-full border border-gold-500/50 bg-gold-500/10 text-gold-700">
                <Icon className="size-5" aria-hidden />
              </span>
              <h2 className="mt-6 font-display text-2xl text-navy-900">{title}</h2>
              <p className="mt-3 leading-relaxed text-slate-700">{body}</p>
            </Reveal>
          ))}
        </ul>
      </Container>

      {/* ───────────── Promise band: flows straight into the footer (`-mb-24` cancels the footer's top margin) ───────────── */}
      <section className="relative isolate -mb-24 mt-24 overflow-clip bg-navy-900 py-16 text-white md:mt-32 md:py-24" aria-labelledby="promise-title">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div data-parallax="-0.1" className="absolute left-1/2 top-1/2 w-[1100px] max-w-none -translate-x-1/2 -translate-y-1/2 text-white/[0.04]">
            <Tais gold={0.08} />
          </div>
          <div data-parallax="0.1" className="absolute -right-24 -top-24 size-[360px] rounded-full bg-gold-500/15 blur-3xl" />
        </div>
        <Container>
          <div className="grid items-center gap-12 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
            <Reveal>
              <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">
                <span aria-hidden className="h-px w-10 bg-gold-500" />
                {t("Home.whyTitle")}
              </p>
              <h2 id="promise-title" className="display mt-6 text-balance text-4xl text-white sm:text-5xl">
                {t("Home.dealsTitle")}
              </h2>
              <p className="mt-5 max-w-lg text-lg leading-relaxed text-slate-300">{t("Home.dealsBody", { hours: RENTAL_POLICY.freeCancellationHoursBeforePickup })}</p>
              <div className="mt-9 flex flex-wrap gap-3">
                <ButtonLink href="/vehicles" size="lg">
                  {t("Pages.dealsCta")}
                  <ArrowRight className="size-4" aria-hidden />
                </ButtonLink>
              </div>
            </Reveal>
            <ul className="grid grid-cols-2 gap-4">
              {promises.map(({ icon: Icon, label }, i) => (
                <Reveal as="li" key={label} delay={i} className="rounded-3xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm">
                  <Icon className="size-8 text-gold-500" strokeWidth={1.5} aria-hidden />
                  <p className="mt-5 text-base font-semibold leading-snug text-white">{label}</p>
                </Reveal>
              ))}
            </ul>
          </div>
        </Container>
      </section>
    </>
  );
}
