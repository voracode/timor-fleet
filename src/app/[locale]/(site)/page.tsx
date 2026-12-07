import { ArrowRight, ArrowUpRight, CalendarCheck, CalendarDays, CalendarX, Coins, CreditCard, Headset, IdCard, KeyRound, MessageCircleQuestion, Plus, Settings2, ShieldCheck, UserRound, Users, Wallet, Wrench } from "lucide-react";
import Image from "next/image";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { MobileBookBar } from "@/components/site/MobileBookBar";
import { Reveal } from "@/components/site/motion/Reveal";
import { Ridges } from "@/components/site/motion/Ridges";
import { Tais } from "@/components/site/motion/Tais";
import { QuickSearch } from "@/components/site/QuickSearch";
import { VehiclePhoto } from "@/components/site/VehiclePhoto";
import { ButtonLink, Container } from "@/components/ui";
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

/** Desktop column spans so the category cards form a tidy 3 + 2 (or 2 + 2, …) composition. */
function categorySpan(index: number, total: number): string {
  if (total === 5) return index < 3 ? "lg:col-span-2" : "lg:col-span-3";
  if (total === 4 || total === 2) return "lg:col-span-3";
  if (total === 1) return "lg:col-span-6";
  return "lg:col-span-2";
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

  const withImage = vehicles.map((v) => ({ ...v, image: parseImages(v.imagesJson)[0] }));
  const showcase = [...withImage.filter((v) => v.image), ...withImage.filter((v) => !v.image)].slice(0, SHOWCASE_LIMIT);
  // One card per category: its cheapest vehicle gives the "from" price, any vehicle with a photo gives the picture.
  const categories = CATEGORY_ORDER.flatMap((category) => {
    const inCat = withImage.filter((v) => v.category === category);
    if (inCat.length === 0) return [];
    const photo = inCat.find((v) => v.image) ?? inCat[0]!;
    return [{ category, from: inCat[0]!.basePricePerDay.toString(), image: photo.image }];
  });

  const range = defaultRentalRange();
  const cancelHours = RENTAL_POLICY.freeCancellationHoursBeforePickup;
  // Hero strip + closing band: only things the system really does.
  const strip = [
    { icon: Headset, label: t("Trust.support") },
    { icon: CalendarX, label: t("Home.featFreeCancel") },
    { icon: Coins, label: t("Trust.affordableRates") },
    { icon: Wrench, label: t("Trust.wellMaintained") },
  ];
  const why = [
    { icon: Wrench, label: t("Trust.wellMaintained") },
    { icon: Coins, label: t("Trust.affordableRates") },
    { icon: CalendarCheck, label: t("Trust.easyBooking") },
    { icon: Headset, label: t("Trust.support") },
  ];
  const steps = [
    { icon: CalendarDays, title: t("Home.step1Title"), body: t("Home.step1Body") },
    { icon: CreditCard, title: t("Home.step2Title"), body: t("Home.step2Body", { minutes: config.holdMinutes }) },
    { icon: KeyRound, title: t("Home.step3Title"), body: t("Home.step3Body") },
  ];
  const faqIcons = [IdCard, Wallet, UserRound, CalendarX, ShieldCheck];
  const faqs = [1, 2, 3, 4, 5].map((n) => ({
    icon: faqIcons[n - 1]!,
    q: t(`Home.faq${n}Q` as "Home.faq1Q"),
    a: n === 4 ? t("Home.faq4A", { hours: cancelHours }) : t(`Home.faq${n}A` as "Home.faq1A"),
  }));

  return (
    <>
      <MobileBookBar targetId="hero-search" label={t("Nav.bookNow")} hint={t("Home.barHint")} />

      {/* ───────────── 1 · Hero: ridges, a tais pattern field and a disc as parallax layers, the car, copy and a feature strip ───────────── */}
      <section className="relative isolate overflow-clip bg-gradient-to-b from-gold-500/[0.12] via-ivory to-ivory">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div data-parallax="0.03" className="absolute inset-x-0 bottom-0 h-[46%] text-navy-900/[0.07]">
            <Ridges layer={1} className="size-full" />
          </div>
          <div data-parallax="0.06" className="absolute inset-x-0 bottom-0 h-[38%] text-navy-900/[0.11]">
            <Ridges layer={2} className="size-full" />
          </div>
          <div data-parallax="0.1" className="absolute inset-x-0 bottom-0 h-[28%] text-navy-900/[0.16]">
            <Ridges layer={3} className="size-full" />
          </div>
        </div>

        <Container className="pt-10 md:pt-16">
          <div className="grid items-center gap-8 md:grid-cols-[1fr_1.05fr] md:gap-4">
            <Reveal className="relative z-10">
              <div data-parallax="0.04">
                <Eyebrow>{t("Hero.eyebrow")}</Eyebrow>
                <h1 className="display mt-6 text-[clamp(2.75rem,6vw,5rem)] text-navy-900">
                  {t("Hero.titleA")}
                  <span className="block text-balance text-crimson-600">{t("Hero.titleB")}</span>
                </h1>
                <p className="mt-6 max-w-md text-lg leading-relaxed text-muted">{t("Hero.subtitle")}</p>
                <div className="mt-9 flex flex-wrap gap-3">
                  <ButtonLink href="/vehicles" size="lg">
                    {t("Hero.bookYourRide")}
                    <ArrowRight className="size-4" aria-hidden />
                  </ButtonLink>
                  <ButtonLink href="/vehicles" variant="outline" size="lg">
                    {t("Hero.exploreFleet")}
                  </ButtonLink>
                </div>
              </div>
            </Reveal>

            <Reveal delay={2} className="mt-6 md:mt-0">
              {/* No parallax on the car: the tais field and the gold disc are centred on it, so all three stay locked together. */}
              <div className="relative mx-auto aspect-[1096/640] w-full max-w-xl md:max-w-none">
                <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 aspect-square w-[150%] max-w-none -translate-x-1/2 -translate-y-1/2 text-navy-900/[0.16]">
                  <div className="absolute inset-[22%] rounded-full bg-gradient-to-br from-gold-500/45 via-gold-500/[0.12] to-transparent ring-1 ring-gold-500/30" />
                  <Tais className="absolute inset-0" />
                </div>
                {/* Soft ground shadow so the cut-out sits on the road instead of floating. */}
                <div aria-hidden className="absolute inset-x-[10%] bottom-[7%] h-8 rounded-full bg-navy-900/30 blur-2xl" />
                <Image src="/brand/hero-pajero-sport-2.webp" alt="Mitsubishi Pajero Sport" fill priority sizes="(min-width: 768px) 52vw, 100vw" className="relative object-contain" />
              </div>
            </Reveal>
          </div>

          <Reveal className="relative z-10 mt-10 pb-24 md:mt-12">
            {/* Just icons and text: no bar or card behind them. */}
            <ul className="grid grid-cols-2 gap-y-6 py-5 md:grid-cols-4 md:divide-x md:divide-navy-900/15">
              {strip.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-3 px-5">
                  <Icon className="size-8 shrink-0 text-gold-700" strokeWidth={1.5} aria-hidden />
                  <span className="text-sm font-semibold leading-snug text-navy-900">{label}</span>
                </li>
              ))}
            </ul>
          </Reveal>
        </Container>
      </section>

      {/* Quick search */}
      <Container className="relative z-10 -mt-16">
        <Reveal>
          <div id="hero-search">
            <QuickSearch floating defaults={{ ...range, serviceType: "SELF_DRIVE" }} minStart={minPickupInput()} leadMinutes={RENTAL_POLICY.minLeadMinutes} />
          </div>
        </Reveal>
      </Container>

      {/* ───────────── 2 · Choose your ride: text on the left, one card per vehicle type on the right ───────────── */}
      <Container className="mt-24 md:mt-32">
        <div className="grid items-center gap-10 lg:grid-cols-[0.8fr_2fr] lg:gap-14">
          <Reveal>
            <Eyebrow>{t("Catalog.eyebrow")}</Eyebrow>
            <h2 className="display mt-5 text-balance text-4xl text-navy-900 sm:text-5xl">{t("Catalog.title")}</h2>
            <p className="mt-6 max-w-sm text-lg leading-relaxed text-muted">{t("Home.rideLead")}</p>
            <ButtonLink href="/vehicles" variant="outline" size="lg" className="mt-8">
              {t("Home.rideCta")}
              <ArrowRight className="size-4" aria-hidden />
            </ButtonLink>
          </Reveal>

          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {categories.map(({ category, from, image }, i) => (
              <Reveal as="li" key={category} delay={i % 3} className={`${categorySpan(i, categories.length)} ${categories.length % 2 === 1 && i === categories.length - 1 ? "max-sm:col-span-2" : ""}`}>
                <Link
                  href={{ pathname: "/vehicles", query: { category } }}
                  className="group flex h-full flex-col overflow-clip rounded-3xl border border-navy-900/10 bg-white transition-colors hover:border-navy-900/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900"
                >
                  <div className="relative aspect-[16/10] bg-slate-100">
                    <VehiclePhoto image={image} sizes="(min-width: 1024px) 26vw, (min-width: 640px) 30vw, 50vw" fallbackAlt={t(`Enums.vehicleCategory.${category}.name`)} />
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="font-display text-xl text-navy-900">{t(`Enums.vehicleCategory.${category}.name`)}</h3>
                    <p className="mt-1.5 flex-1 text-sm leading-snug text-muted">{t(`Enums.vehicleCategory.${category}.description`)}</p>
                    <p className="mt-4 text-sm text-muted">
                      {t("Catalog.from")} <span className="font-display text-lg font-semibold text-crimson-700">{formatUSD(from)}</span>/{t("Units.perDay")}
                    </p>
                  </div>
                </Link>
              </Reveal>
            ))}
          </ul>
        </div>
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
            {categories.map(({ category }) => (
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

      {/* ───────────── 4 · Special deals: a real policy (free cancellation), not an invented promo code ───────────── */}
      <Container className="mt-24 md:mt-32">
        <Reveal>
          <div className="relative isolate overflow-clip rounded-[2rem] border border-gold-500/30 bg-gradient-to-br from-gold-500/20 via-gold-500/[0.08] to-white px-8 py-14 sm:px-14 md:py-16">
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[60%] text-navy-900/[0.07]">
              <Ridges layer={2} className="size-full" />
            </div>
            <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[40%] text-navy-900/[0.1]">
              <Ridges layer={3} className="size-full" />
            </div>
            <div className="grid items-center gap-12 md:grid-cols-[1.4fr_1fr]">
              <div>
                <Eyebrow>{t("Nav.deals")}</Eyebrow>
                <h2 className="display mt-5 max-w-xl text-balance text-4xl text-navy-900 sm:text-5xl">{t("Home.dealsTitle")}</h2>
                <p className="mt-5 max-w-md text-lg leading-relaxed text-slate-700">{t("Home.dealsBody", { hours: cancelHours })}</p>
                <ButtonLink href="/deals" size="lg" className="mt-8">
                  {t("Home.dealsCta")}
                  <ArrowRight className="size-4" aria-hidden />
                </ButtonLink>
              </div>
              {/* Static "stamp"; it is rotated for character and never moves. */}
              <div className="mx-auto -rotate-3 rounded-2xl border-2 border-dashed border-navy-900/50 bg-navy-900 px-10 py-9 text-center text-white shadow-xl shadow-navy-900/20">
                <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">{t("Home.dealsStamp")}</p>
                <p className="display mt-3 text-7xl text-white">
                  {cancelHours}
                  <span className="ml-1 text-4xl text-gold-500">h</span>
                </p>
              </div>
            </div>
          </div>
        </Reveal>
      </Container>

      {/* ───────────── 4 · How it works: a dark band for rhythm; glass cards, outlined numerals, a line that draws on scroll ───────────── */}
      <section className="relative isolate mt-28 overflow-clip bg-navy-900 py-24 text-white md:mt-40 md:py-32" aria-labelledby="steps-title">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div data-parallax="-0.09" className="absolute -left-48 top-0 w-[1000px] max-w-none text-white/[0.045]">
            <Tais gold={0.09} />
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

      {/* ───────────── 6 · FAQ: icon cards, first one open, a contact card that follows the scroll ───────────── */}
      <section className="relative isolate mt-28 md:mt-40" aria-labelledby="faq-title">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-clip">
          <div data-parallax="-0.08" className="absolute -left-56 top-0 w-[900px] max-w-none text-navy-900/[0.09]">
            <Tais gold={0.3} />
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

      {/* ───────────── 7 · Why choose us: a dark band that flows straight into the footer ───────────── */}
      {/* `-mb-24` cancels the footer's top margin, so the two dark areas touch with no ivory gap. */}
      <section className="relative isolate -mb-24 mt-24 overflow-clip bg-navy-900 py-16 text-white md:mt-32 md:py-20" aria-labelledby="why-title">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
          <div data-parallax="-0.1" className="absolute left-1/2 top-1/2 w-[1100px] max-w-none -translate-x-1/2 -translate-y-1/2 text-white/[0.04]">
            <Tais gold={0.08} />
          </div>
          <div data-parallax="0.1" className="absolute -right-24 -top-24 size-[360px] rounded-full bg-gold-500/15 blur-3xl" />
        </div>
        <Container>
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_2.2fr] lg:gap-14">
            <Reveal className="flex items-center gap-5">
              <span className="flex size-16 shrink-0 items-center justify-center rounded-full border border-gold-500/50 bg-gold-500/10 text-gold-500">
                <ShieldCheck className="size-8" aria-hidden />
              </span>
              <div>
                <h2 id="why-title" className="font-display text-2xl leading-tight text-white sm:text-3xl">
                  {t("Home.whyTitle")}
                </h2>
                <p className="mt-2 text-slate-300">{t("Brand.tagline")}</p>
              </div>
            </Reveal>
            <ul className="grid grid-cols-2 gap-y-8 md:grid-cols-4 md:divide-x md:divide-white/15">
              {why.map(({ icon: Icon, label }, i) => (
                <Reveal as="li" key={label} delay={i} className="flex flex-col items-center gap-3 px-4 text-center">
                  <Icon className="size-8 text-gold-500" strokeWidth={1.5} aria-hidden />
                  <span className="text-sm font-semibold leading-snug text-white">{label}</span>
                </Reveal>
              ))}
            </ul>
          </div>
        </Container>
      </section>
    </>
  );
}
