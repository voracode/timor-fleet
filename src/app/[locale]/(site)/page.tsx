import { ArrowUpRight, CalendarCheck, CalendarDays, CalendarX, Car, Coins, CreditCard, Headset, IdCard, KeyRound, Languages, LayoutGrid, MessageCircleQuestion, Plus, Settings2, ShieldCheck, UserRound, Users, Wallet, Wrench } from "lucide-react";
import Image from "next/image";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { MobileBookBar } from "@/components/site/MobileBookBar";
import { Reveal } from "@/components/site/motion/Reveal";
import { Topography } from "@/components/site/motion/Topography";
import { QuickSearch } from "@/components/site/QuickSearch";
import { VehiclePhoto } from "@/components/site/VehiclePhoto";
import { ButtonLink, Container } from "@/components/ui";
import { REVIEWS } from "@/content/reviews";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { defaultRentalRange, minPickupInput } from "@/lib/datetime/defaults";
import { formatUSD } from "@/lib/money";
import { parseImages } from "@/lib/vehicle-images";
import { getContainer } from "@/server/container";
import { RENTAL_POLICY } from "@/server/services/pricing";

type Props = { params: Promise<{ locale: string }> };

const CATEGORY_ORDER = ["ECONOMY", "SUV", "LUXURY", "VAN", "PICKUP"] as const;
const SHOWCASE_LIMIT = 6; // 3 + 3, then a button to the full fleet

/** Small gold-on-ivory label with a hairline, used above every section title. */
function Eyebrow({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-gold-700">
      <span aria-hidden className="h-px w-10 bg-gold-500" />
      {children}
    </p>
  );
}

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const { db, config } = getContainer();
  const vehicles = await db.vehicle.findMany({
    where: { status: "ACTIVE" },
    orderBy: { basePricePerDay: "asc" },
    select: { id: true, brand: true, model: true, category: true, basePricePerDay: true, imagesJson: true, seatCapacity: true, transmission: true },
  });

  const categories = CATEGORY_ORDER.filter((c) => vehicles.some((v) => v.category === c));
  const withImage = vehicles.map((v) => ({ ...v, image: parseImages(v.imagesJson)[0] }));
  const showcase = [...withImage.filter((v) => v.image), ...withImage.filter((v) => !v.image)].slice(0, SHOWCASE_LIMIT);

  const range = defaultRentalRange();
  const [IconMaintained, IconRates, IconBooking, IconSupport] = [Wrench, Coins, CalendarCheck, Headset];
  const values = [
    { icon: Wrench, title: t("Trust.wellMaintained"), body: t("Home.valueMaintainedBody") },
    { icon: Coins, title: t("Trust.affordableRates"), body: t("Home.valueRatesBody") },
    { icon: CalendarCheck, title: t("Trust.easyBooking"), body: t("Home.valueBookingBody") },
    { icon: Headset, title: t("Trust.support"), body: t("Home.valueSupportBody") },
  ];
  const steps = [
    { icon: CalendarDays, title: t("Home.step1Title"), body: t("Home.step1Body") },
    { icon: CreditCard, title: t("Home.step2Title"), body: t("Home.step2Body", { minutes: config.holdMinutes }) },
    { icon: KeyRound, title: t("Home.step3Title"), body: t("Home.step3Body") },
  ];
  // Only facts the system actually knows — no invented ratings or customer counts.
  const stats = [
    { icon: Car, value: vehicles.length, label: t("Home.statVehicles") },
    { icon: LayoutGrid, value: categories.length, label: t("Home.statTypes") },
    { icon: Languages, value: routing.locales.length, label: t("Home.statLanguages") },
    { icon: Wallet, value: 3, label: t("Home.statPayments") },
  ];
  const faqIcons = [IdCard, Wallet, UserRound, CalendarX, ShieldCheck];
  const faqs = [1, 2, 3, 4, 5].map((n) => ({
    icon: faqIcons[n - 1]!,
    q: t(`Home.faq${n}Q` as "Home.faq1Q"),
    a: n === 4 ? t("Home.faq4A", { hours: RENTAL_POLICY.freeCancellationHoursBeforePickup }) : t(`Home.faq${n}A` as "Home.faq1A"),
  }));

  return (
    <>
      <MobileBookBar targetId="hero-search" label={t("Nav.bookNow")} hint={t("Home.barHint")} />

      {/* ───────────── 1 · Hero: three parallax layers (contours → car → copy) ───────────── */}
      <section className="relative isolate overflow-clip">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div data-parallax="-0.08" className="absolute -right-40 -top-32 w-[960px] max-w-none text-navy-900/[0.07]">
            <Topography />
          </div>
          <div data-parallax="0.12" className="absolute right-[6%] top-[14%] size-[460px] rounded-full bg-gold-500/15 blur-3xl" />
        </div>

        <Container className="grid items-center gap-8 pb-40 pt-10 md:grid-cols-[1fr_1.05fr] md:gap-4 md:pb-48 md:pt-20">
          <Reveal>
            <div data-parallax="0.04">
              <Eyebrow>{t("Hero.eyebrow")}</Eyebrow>
              <h1 className="display mt-6 text-balance text-[clamp(2.5rem,5.6vw,4.75rem)] text-navy-900">{t("Hero.title")}</h1>
              <p className="mt-6 max-w-md text-lg leading-relaxed text-muted">{t("Hero.subtitle")}</p>
              <div className="mt-9 flex flex-wrap gap-3">
                <ButtonLink href="/vehicles" size="lg">
                  {t("Hero.bookYourRide")}
                </ButtonLink>
                <ButtonLink href="/vehicles" variant="outline" size="lg">
                  {t("Hero.exploreFleet")}
                </ButtonLink>
              </div>
            </div>
          </Reveal>

          <Reveal delay={2} className="mt-6 md:mt-0">
            <div data-parallax="0.14" className="relative mx-auto aspect-[1096/640] w-full max-w-xl md:max-w-none">
              {/* Soft ground shadow so the cut-out sits on the page instead of floating. */}
              <div aria-hidden className="absolute inset-x-[10%] bottom-[7%] h-8 rounded-full bg-navy-900/30 blur-2xl" />
              <Image src="/brand/hero-pajero-sport-2.webp" alt="Mitsubishi Pajero Sport" fill priority sizes="(min-width: 768px) 52vw, 100vw" className="relative object-contain" />
            </div>
          </Reveal>
        </Container>
      </section>

      {/* Glass search card overlapping the hero's lower edge */}
      <Container className="relative z-10 -mt-24 md:-mt-28">
        <Reveal>
          <div id="hero-search">
            <QuickSearch floating defaults={{ ...range, serviceType: "SELF_DRIVE" }} minStart={minPickupInput()} leadMinutes={RENTAL_POLICY.minLeadMinutes} />
          </div>
        </Reveal>
      </Container>

      {/* ───────────── 2 · Value proposition: a bento grid — one dark hero card, then lighter cards of different sizes ───────────── */}
      <Container className="mt-28 md:mt-40">
        <Reveal className="max-w-2xl">
          <Eyebrow>{t("Home.valueEyebrow")}</Eyebrow>
          <h2 className="display mt-5 text-balance text-4xl text-navy-900 sm:text-5xl md:text-6xl">{t("Home.valueTitle")}</h2>
        </Reveal>

        <ul className="mt-14 grid gap-5 lg:grid-cols-3">
          {/* A · well maintained (wide, dark, with the car) */}
          <Reveal as="li" className="lg:col-span-2">
            <div className="group relative flex h-full min-h-[24rem] flex-col overflow-clip rounded-3xl bg-navy-900 p-8 text-white sm:p-10 lg:block">
              <div aria-hidden className="pointer-events-none absolute inset-0">
                <div className="absolute -left-24 -top-24 w-[640px] max-w-none text-white/[0.07]">
                  <Topography />
                </div>
                <div className="absolute -bottom-24 right-0 size-[360px] rounded-full bg-gold-500/20 blur-3xl" />
              </div>
              {/* Close-up, vertically centred on the right; a dark fade on the left keeps the text readable. */}
              <div className="relative order-2 mt-8 lg:absolute lg:-right-16 lg:top-1/2 lg:mt-0 lg:w-[86%] lg:-translate-y-1/2">
                <div data-parallax="0.04" className="relative aspect-[1186/652] w-full">
                  <div aria-hidden className="absolute inset-x-[10%] bottom-[8%] h-6 rounded-full bg-black/50 blur-xl" />
                  <Image src="/brand/feature-hilux.webp" alt="" fill sizes="(min-width: 1024px) 58vw, 130vw" className="relative object-contain opacity-85 lg:opacity-70" />
                </div>
              </div>
              <div aria-hidden className="pointer-events-none absolute inset-y-0 left-0 z-[5] hidden w-[50%] bg-gradient-to-r from-navy-900 via-navy-900/80 to-transparent lg:block" />
              <div className="relative z-10 max-w-[17rem] lg:max-w-[15.5rem]">
                <span className="flex size-12 items-center justify-center rounded-full border border-gold-500/40 bg-gold-500/10 text-gold-500">
                  <IconMaintained className="size-5" aria-hidden />
                </span>
                <h3 className="mt-8 font-display text-3xl leading-tight">{values[0]!.title}</h3>
                <p className="mt-4 leading-relaxed text-slate-300">{values[0]!.body}</p>
              </div>
            </div>
          </Reveal>

          {/* B · affordable rates */}
          <Reveal as="li" delay={1}>
            <div className="group relative flex h-full min-h-[24rem] flex-col justify-end overflow-clip rounded-3xl border border-navy-900/10 bg-white p-8 sm:p-10">
              <span
                aria-hidden
                className="display pointer-events-none absolute -right-2 -top-6 select-none text-[11rem] leading-none text-transparent [-webkit-text-stroke:1px_rgba(212,175,55,0.55)]"
              >
                $
              </span>
              <span className="absolute left-8 top-8 flex size-12 items-center justify-center rounded-full border border-gold-500/50 bg-gold-500/10 text-gold-700 sm:left-10 sm:top-10">
                <IconRates className="size-5" aria-hidden />
              </span>
              <h3 className="font-display text-2xl text-navy-900">{values[1]!.title}</h3>
              <p className="mt-3 leading-relaxed text-muted">{values[1]!.body}</p>
            </div>
          </Reveal>

          {/* C · easy booking */}
          <Reveal as="li" delay={1}>
            <div className="group flex h-full flex-col rounded-3xl border border-navy-900/10 bg-white p-8 sm:p-10">
              <span className="flex size-12 items-center justify-center rounded-full border border-gold-500/50 bg-gold-500/10 text-gold-700 transition-colors group-hover:bg-gold-500 group-hover:text-navy-900">
                <IconBooking className="size-5" aria-hidden />
              </span>
              <h3 className="mt-8 font-display text-2xl text-navy-900">{values[2]!.title}</h3>
              <p className="mt-3 leading-relaxed text-muted">{values[2]!.body}</p>
            </div>
          </Reveal>

          {/* D · support (wide, warm tint, with a contact action) */}
          <Reveal as="li" delay={2} className="lg:col-span-2">
            <div className="group relative flex h-full flex-col justify-between gap-8 overflow-clip rounded-3xl border border-gold-500/30 bg-gradient-to-br from-gold-500/15 via-gold-500/5 to-transparent p-8 sm:flex-row sm:items-center sm:p-10">
              <div className="max-w-md">
                <span className="flex size-12 items-center justify-center rounded-full bg-navy-900 text-gold-500">
                  <IconSupport className="size-5" aria-hidden />
                </span>
                <h3 className="mt-8 font-display text-2xl text-navy-900">{values[3]!.title}</h3>
                <p className="mt-3 leading-relaxed text-slate-700">{values[3]!.body}</p>
              </div>
              <ButtonLink href="/contact" variant="dark" size="lg" className="shrink-0 self-start sm:self-center">
                {t("Nav.contact")}
                <ArrowUpRight className="size-4" aria-hidden />
              </ButtonLink>
            </div>
          </Reveal>
        </ul>
      </Container>

      {/* ───────────── 3 · Fleet showcase ───────────── */}
      <section className="mt-28 md:mt-40" aria-labelledby="fleet-title">
        <Container>
          <Reveal className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <Eyebrow>{t("Home.fleetEyebrow")}</Eyebrow>
              <h2 id="fleet-title" className="display mt-5 max-w-xl text-4xl text-navy-900 sm:text-5xl">
                {t("Home.fleetTitle")}
              </h2>
            </div>
          </Reveal>

          <Reveal delay={1} className="mt-8 flex flex-wrap gap-2">
            {categories.map((category) => (
              <Link
                key={category}
                href={{ pathname: "/vehicles", query: { category } }}
                className="rounded-full border border-navy-900/15 px-4 py-2 text-sm font-medium text-navy-900 transition-colors hover:border-navy-900 hover:bg-navy-900 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900"
              >
                {t(`Enums.vehicleCategory.${category}.name`)}
              </Link>
            ))}
          </Reveal>

          <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {showcase.map((v, i) => (
              <Reveal as="li" key={v.id} delay={i % 3} className="h-full">
                <Link href={`/vehicles/${v.id}`} className="group block h-full rounded-3xl border border-navy-900/10 bg-white">
                  <div className="relative aspect-[4/3] overflow-clip bg-slate-100">
                    <VehiclePhoto
                      image={v.image}
                      sizes="(min-width: 1024px) 31vw, (min-width: 640px) 46vw, 100vw"
                      fallbackAlt={`${v.brand} ${v.model}`}
                      className=""
                    />
                  </div>
                  <div className="relative p-6">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-700">{t(`Enums.vehicleCategory.${v.category}.name`)}</p>
                    <h3 className="mt-2 font-display text-2xl text-navy-900">
                      {v.brand} {v.model}
                    </h3>
                    <p className="mt-3 flex items-center gap-4 text-sm text-muted">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="size-4" aria-hidden />
                        {t("Units.seats", { count: v.seatCapacity })}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Settings2 className="size-4" aria-hidden />
                        {t(`Enums.transmission.${v.transmission}`)}
                      </span>
                    </p>
                    <div className="mt-6 flex items-end justify-between border-t border-navy-900/10 pt-5">
                      <p className="text-sm text-muted">
                        {t("Catalog.from")} <span className="font-display text-2xl font-semibold text-navy-900">{formatUSD(v.basePricePerDay.toString())}</span>/{t("Units.perDay")}
                      </p>
                      <span className="flex size-10 items-center justify-center rounded-full bg-navy-900 text-white transition-colors group-hover:bg-crimson-600">
                        <ArrowUpRight className="size-4" aria-hidden />
                      </span>
                    </div>
                  </div>
                </Link>
              </Reveal>
            ))}
          </ul>

          <Reveal className="mt-12 flex justify-center">
            <ButtonLink href="/vehicles" variant="dark" size="lg">
              {t("Home.fleetAll")}
              <ArrowUpRight className="size-4" aria-hidden />
            </ButtonLink>
          </Reveal>
        </Container>
      </section>

      {/* ───────────── 4 · How it works: a dark band for rhythm; glass cards, outlined numerals, a line that draws on scroll ───────────── */}
      <section className="relative isolate mt-28 overflow-clip bg-navy-900 py-24 text-white md:mt-40 md:py-32" aria-labelledby="steps-title">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div data-parallax="-0.09" className="absolute -left-48 top-0 w-[1000px] max-w-none text-white/[0.07]">
            <Topography />
          </div>
          <div data-parallax="0.1" className="absolute -right-24 top-1/3 size-[480px] rounded-full bg-gold-500/15 blur-3xl" />
        </div>

        <Container>
          <Reveal className="max-w-xl">
            <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">
              <span aria-hidden className="h-px w-10 bg-gold-500" />
              {t("Home.stepsEyebrow")}
            </p>
            <h2 id="steps-title" className="display mt-5 text-4xl text-white sm:text-5xl">
              {t("Home.stepsTitle")}
            </h2>
          </Reveal>

          <div className="relative mt-16">
            {/* Track + gold line that draws as the section scrolls past (desktop). */}
            <div aria-hidden className="absolute left-0 right-0 top-[6px] hidden h-px bg-white/15 md:block" />
            <div aria-hidden data-progress="x" className="absolute left-0 right-0 top-[6px] hidden h-px origin-left bg-gold-500 md:block" />

            <ol className="grid gap-6 md:grid-cols-3 md:gap-8">
              {steps.map((step, i) => (
                <Reveal as="li" key={step.title} delay={i} className="relative md:pt-12">
                  <span aria-hidden className="absolute left-0 top-0 hidden size-3.5 rounded-full bg-gold-500 ring-[6px] ring-navy-900 md:block" />
                  <div className="group h-full rounded-3xl border border-white/10 bg-white/[0.04] p-8 backdrop-blur-sm transition-colors hover:border-gold-500/40 md:p-9">
                    <div className="flex items-start justify-between">
                      <span aria-hidden className="display text-7xl leading-none text-transparent [-webkit-text-stroke:1px_rgba(212,175,55,0.85)]">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="flex size-12 items-center justify-center rounded-full border border-gold-500/40 bg-gold-500/10 text-gold-500 transition-colors group-hover:bg-gold-500 group-hover:text-navy-900">
                        <step.icon className="size-5" aria-hidden />
                      </span>
                    </div>
                    <h3 className="mt-10 font-display text-2xl text-white">{step.title}</h3>
                    <p className="mt-3 leading-relaxed text-slate-300">{step.body}</p>
                  </div>
                </Reveal>
              ))}
            </ol>
          </div>
        </Container>
      </section>

      {/* ───────────── 5 · Social proof: real facts, and real reviews only when there are some ───────────── */}
      <Container className="mt-28 md:mt-40">
        <div className="grid items-center gap-14 lg:grid-cols-[1fr_1.15fr] lg:gap-20">
          <Reveal>
            <Eyebrow>{t("Home.proofEyebrow")}</Eyebrow>
            <h2 className="display mt-5 text-4xl text-navy-900 sm:text-5xl">{t("Home.proofTitle")}</h2>
            <p className="mt-6 max-w-md text-lg leading-relaxed text-muted">{t("Home.proofLead")}</p>
            <ButtonLink href="/vehicles" variant="outline" size="lg" className="mt-9">
              {t("Home.fleetAll")}
              <ArrowUpRight className="size-4" aria-hidden />
            </ButtonLink>
          </Reveal>

          {/* Staggered tiles: every second one sits lower, so the block reads as a composition, not a table. */}
          <dl className="grid grid-cols-2 gap-4 pb-8 sm:gap-5">
            {stats.map((s, i) => (
              <Reveal key={s.label} delay={i} className="even:relative even:top-8">
                <div className="group flex h-full flex-col-reverse rounded-3xl border border-navy-900/10 bg-white p-6 sm:p-8">
                  <dt className="mt-1 text-sm text-muted">{s.label}</dt>
                  <dd className="flex items-end justify-between">
                    <span className="display text-6xl text-navy-900 sm:text-7xl">{s.value}</span>
                    <span className="mb-2 flex size-11 items-center justify-center rounded-full border border-gold-500/50 bg-gold-500/10 text-gold-700 transition-colors group-hover:bg-gold-500 group-hover:text-navy-900">
                      <s.icon className="size-5" aria-hidden />
                    </span>
                  </dd>
                </div>
              </Reveal>
            ))}
          </dl>
        </div>

        {REVIEWS.length > 0 && (
          <div className="mt-20">
            <h3 className="display text-3xl text-navy-900">{t("Home.reviewsTitle")}</h3>
            <ul className="mt-8 grid gap-5 md:grid-cols-3">
              {REVIEWS.map((r, i) => (
                <Reveal as="li" key={r.name + i} delay={i} className="rounded-3xl border border-navy-900/10 bg-white p-8">
                  <figure>
                    <blockquote className="font-display text-xl leading-snug text-navy-900">“{r.quote}”</blockquote>
                    <figcaption className="mt-6 text-sm text-muted">
                      <span className="font-semibold text-navy-900">{r.name}</span>
                      {r.trip && <span> · {r.trip}</span>}
                    </figcaption>
                  </figure>
                </Reveal>
              ))}
            </ul>
          </div>
        )}
      </Container>

      {/* ───────────── 6 · FAQ: icon cards, first one open, a contact card that follows the scroll ───────────── */}
      <section className="relative isolate mt-28 md:mt-40" aria-labelledby="faq-title">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-clip">
          <div data-parallax="-0.08" className="absolute -left-56 top-0 w-[900px] max-w-none text-navy-900/[0.05]">
            <Topography />
          </div>
        </div>
        <Container>
          <div className="grid gap-12 lg:grid-cols-[1fr_1.55fr] lg:gap-20">
            <Reveal className="lg:sticky lg:top-28 lg:self-start">
              <Eyebrow>{t("Home.faqEyebrow")}</Eyebrow>
              <h2 id="faq-title" className="display mt-5 text-4xl text-navy-900 sm:text-5xl">
                {t("Home.faqTitle")}
              </h2>

              <div className="relative mt-10 overflow-clip rounded-3xl bg-navy-900 p-8 text-white">
                <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-gold-500/20 blur-3xl" />
                <MessageCircleQuestion className="size-7 text-gold-500" aria-hidden />
                <p className="mt-5 font-display text-2xl">{t("Home.faqMoreTitle")}</p>
                <p className="mt-2 leading-relaxed text-slate-300">{t("Pages.contactLead")}</p>
                <Link
                  href="/contact"
                  className="mt-6 inline-flex h-11 items-center justify-center gap-2 rounded-full bg-ivory px-6 text-sm font-semibold text-navy-900 transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  {t("Nav.contact")}
                  <ArrowUpRight className="size-4" aria-hidden />
                </Link>
              </div>
            </Reveal>

            <ul className="space-y-3">
              {faqs.map((f, i) => (
                <Reveal as="li" key={f.q} delay={Math.min(i, 3)}>
                  <details
                    open={i === 0}
                    className="group rounded-2xl border border-navy-900/10 bg-white transition-[border-color,box-shadow] duration-300 open:border-gold-500/60 open:shadow-xl open:shadow-navy-900/[0.06]"
                  >
                    <summary className="flex min-h-[4.5rem] cursor-pointer list-none items-center gap-4 px-5 py-4 text-left marker:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900 sm:px-6 [&::-webkit-details-marker]:hidden">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-gold-500/10 text-gold-700 transition-colors group-open:bg-gold-500 group-open:text-navy-900">
                        <f.icon className="size-5" aria-hidden />
                      </span>
                      <span className="flex-1 font-display text-lg text-navy-900 sm:text-xl">{f.q}</span>
                      <span className="faq-plus flex size-9 shrink-0 items-center justify-center rounded-full border border-navy-900/15 text-navy-900 transition-colors group-hover:border-navy-900 group-open:border-navy-900 group-open:bg-navy-900 group-open:text-white">
                        <Plus className="size-4" aria-hidden />
                      </span>
                    </summary>
                    <div className="faq-body px-5 pb-6 sm:px-6">
                      <p className="ml-[3.75rem] max-w-xl leading-relaxed text-muted">{f.a}</p>
                    </div>
                  </details>
                </Reveal>
              ))}
            </ul>
          </div>
        </Container>
      </section>

      {/* ───────────── 7 · Final call to action: one navy composition that flows straight into the footer ───────────── */}
      {/* `-mb-24` cancels the footer's top margin, so the two dark areas touch with no ivory gap. */}
      <section className="relative isolate -mb-24 mt-28 overflow-clip bg-navy-900 pb-24 pt-24 text-center text-white md:mt-40 md:pb-28 md:pt-32" aria-labelledby="cta-title">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div data-parallax="-0.1" className="absolute left-1/2 top-1/2 w-[1100px] max-w-none -translate-x-1/2 -translate-y-1/2 text-white/[0.07]">
            <Topography />
          </div>
          <div data-parallax="0.12" className="absolute -bottom-48 left-1/2 size-[520px] -translate-x-1/2 rounded-full bg-gold-500/20 blur-3xl" />
        </div>
        <Container>
          <Reveal>
            <p className="inline-flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">
              <span aria-hidden className="h-px w-10 bg-gold-500" />
              {t("Hero.eyebrow")}
              <span aria-hidden className="h-px w-10 bg-gold-500" />
            </p>
            <h2 id="cta-title" className="display mx-auto mt-6 max-w-3xl text-balance text-5xl text-white sm:text-6xl md:text-7xl">
              {t("Home.ctaTitle")}
            </h2>
            <p className="mx-auto mt-6 max-w-md text-lg text-slate-300">{t("Home.ctaBody")}</p>
            <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
              <ButtonLink href="/vehicles" size="lg">
                {t("Hero.bookYourRide")}
              </ButtonLink>
              <Link
                href="/contact"
                className="inline-flex h-12 items-center justify-center rounded-full border border-white/40 px-7 text-base font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                {t("Nav.contact")}
              </Link>
            </div>
          </Reveal>

          {/* Reassurance row: only things the booking system really does. */}
          <ul className="mx-auto mt-16 grid max-w-4xl gap-4 text-left sm:grid-cols-3">
            {[
              { icon: CalendarX, text: t("Vehicle.policyFree", { hours: RENTAL_POLICY.freeCancellationHoursBeforePickup }) },
              { icon: ShieldCheck, text: t("Vehicle.deposit") },
              { icon: Coins, text: t("Trust.affordableRates") },
            ].map(({ icon: Icon, text }, i) => (
              <Reveal as="li" key={text} delay={i} className="flex items-start gap-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gold-500/15 text-gold-500">
                  <Icon className="size-5" aria-hidden />
                </span>
                <span className="pt-1.5 text-sm leading-snug text-slate-200">{text}</span>
              </Reveal>
            ))}
          </ul>
        </Container>
      </section>
    </>
  );
}
