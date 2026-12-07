import { ArrowUpRight, CalendarCheck, ChevronDown, Coins, Headset, Settings2, Users, Wrench } from "lucide-react";
import Image from "next/image";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { MobileBookBar } from "@/components/site/MobileBookBar";
import { FleetCarousel } from "@/components/site/motion/FleetCarousel";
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
const SHOWCASE_LIMIT = 8;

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
  const values = [
    { icon: Wrench, title: t("Trust.wellMaintained"), body: t("Home.valueMaintainedBody") },
    { icon: Coins, title: t("Trust.affordableRates"), body: t("Home.valueRatesBody") },
    { icon: CalendarCheck, title: t("Trust.easyBooking"), body: t("Home.valueBookingBody") },
    { icon: Headset, title: t("Trust.support"), body: t("Home.valueSupportBody") },
  ];
  const steps = [
    { title: t("Home.step1Title"), body: t("Home.step1Body") },
    { title: t("Home.step2Title"), body: t("Home.step2Body", { minutes: config.holdMinutes }) },
    { title: t("Home.step3Title"), body: t("Home.step3Body") },
  ];
  // Only facts the system actually knows — no invented ratings or customer counts.
  const stats = [
    { value: vehicles.length, label: t("Home.statVehicles") },
    { value: categories.length, label: t("Home.statTypes") },
    { value: routing.locales.length, label: t("Home.statLanguages") },
    { value: 3, label: t("Home.statPayments") },
  ];
  const faqs = [1, 2, 3, 4, 5].map((n) => ({
    q: t(`Home.faq${n}Q` as "Home.faq1Q"),
    a: n === 4 ? t("Home.faq4A", { hours: RENTAL_POLICY.freeCancellationHoursBeforePickup }) : t(`Home.faq${n}A` as "Home.faq1A"),
  }));

  return (
    <>
      <MobileBookBar targetId="hero-search" label={t("Nav.bookNow")} hint={t("Home.barHint")} />

      {/* ───────────── 1 · Hero: three parallax layers (contours → car → copy) ───────────── */}
      <section className="relative isolate overflow-hidden">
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
                <ButtonLink href="/vehicles" size="lg" data-magnetic="">
                  {t("Hero.bookYourRide")}
                </ButtonLink>
                <ButtonLink href="/vehicles" variant="outline" size="lg" data-magnetic="">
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

      {/* ───────────── 2 · Value proposition ───────────── */}
      <Container className="mt-28 md:mt-36">
        <div className="grid gap-14 lg:grid-cols-[1fr_1.9fr] lg:gap-20">
          <Reveal>
            <Eyebrow>{t("Home.valueEyebrow")}</Eyebrow>
            <h2 className="display mt-5 text-4xl text-navy-900 sm:text-5xl">{t("Home.valueTitle")}</h2>
          </Reveal>
          <ul className="grid gap-x-12 gap-y-10 sm:grid-cols-2">
            {values.map(({ icon: Icon, title, body }, i) => (
              <Reveal as="li" key={title} delay={i} className="border-t border-navy-900/10 pt-6">
                <span className="flex size-11 items-center justify-center rounded-full border border-gold-500/60 text-gold-700">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-5 font-display text-xl text-navy-900">{title}</h3>
                <p className="mt-2 leading-relaxed text-muted">{body}</p>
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
            <Link href="/vehicles" className="nav-link inline-flex items-center gap-1.5 pb-1 text-sm font-semibold">
              {t("Home.fleetAll")}
              <ArrowUpRight className="size-4" aria-hidden />
            </Link>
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

          <div className="mt-6">
            <FleetCarousel label={t("Home.carouselLabel")} prevLabel={t("Home.carouselPrev")} nextLabel={t("Home.carouselNext")}>
              {showcase.map((v, i) => (
                <Reveal as="li" key={v.id} delay={Math.min(i, 3)} className="w-[80%] shrink-0 snap-start py-2 sm:w-[46%] lg:w-[31.5%]">
                  <Link href={`/vehicles/${v.id}`} data-tilt="" className="group block rounded-3xl border border-navy-900/10 bg-white">
                    <div className="relative aspect-[4/3] overflow-hidden bg-slate-100">
                      <VehiclePhoto
                        image={v.image}
                        sizes="(min-width: 1024px) 31vw, (min-width: 640px) 46vw, 80vw"
                        fallbackAlt={`${v.brand} ${v.model}`}
                        className="transition-transform duration-700 ease-out group-hover:scale-105"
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
            </FleetCarousel>
          </div>
        </Container>
      </section>

      {/* ───────────── 4 · How it works ───────────── */}
      <Container className="mt-28 md:mt-40">
        <Reveal className="max-w-xl">
          <Eyebrow>{t("Home.stepsEyebrow")}</Eyebrow>
          <h2 className="display mt-5 text-4xl text-navy-900 sm:text-5xl">{t("Home.stepsTitle")}</h2>
        </Reveal>
        <ol className="relative mt-14 grid gap-12 md:grid-cols-3 md:gap-10">
          {/* Static tracks + crimson lines that draw as the section scrolls past. */}
          <div aria-hidden className="absolute left-0 right-0 top-[22px] hidden h-px bg-navy-900/10 md:block" />
          <div aria-hidden className="absolute bottom-0 left-[22px] top-0 w-px bg-navy-900/10 md:hidden" />
          <div aria-hidden data-progress="x" className="absolute left-0 right-0 top-[22px] hidden h-px origin-left bg-crimson-600 md:block" />
          <div aria-hidden data-progress="y" className="absolute bottom-0 left-[22px] top-0 w-px origin-top bg-crimson-600 md:hidden" />
          {steps.map((step, i) => (
            <Reveal as="li" key={step.title} delay={i} className="relative pl-16 md:pl-0">
              <span className="absolute left-0 top-0 z-10 flex size-11 items-center justify-center rounded-full border border-navy-900/15 bg-ivory font-display text-lg text-navy-900 md:static">
                {i + 1}
              </span>
              <h3 className="font-display text-2xl text-navy-900 md:mt-8">{step.title}</h3>
              <p className="mt-3 max-w-xs leading-relaxed text-muted">{step.body}</p>
            </Reveal>
          ))}
        </ol>
      </Container>

      {/* ───────────── 5 · Social proof: real facts, and real reviews only when there are some ───────────── */}
      <Container className="mt-28 md:mt-40">
        <Reveal className="max-w-xl">
          <Eyebrow>{t("Home.proofEyebrow")}</Eyebrow>
          <h2 className="display mt-5 text-4xl text-navy-900 sm:text-5xl">{t("Home.proofTitle")}</h2>
        </Reveal>
        <dl className="mt-12 grid grid-cols-2 gap-y-10 border-y border-navy-900/10 py-10 md:grid-cols-4">
          {stats.map((s, i) => (
            <Reveal key={s.label} delay={i} className="md:border-l md:border-navy-900/10 md:pl-8 md:first:border-l-0 md:first:pl-0">
              <dd className="display text-6xl text-navy-900">{s.value}</dd>
              <dt className="mt-2 text-sm text-muted">{s.label}</dt>
            </Reveal>
          ))}
        </dl>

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

      {/* ───────────── 6 · FAQ ───────────── */}
      <Container className="mt-28 md:mt-40">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.7fr] lg:gap-20">
          <Reveal>
            <Eyebrow>{t("Home.faqEyebrow")}</Eyebrow>
            <h2 className="display mt-5 text-4xl text-navy-900 sm:text-5xl">{t("Home.faqTitle")}</h2>
          </Reveal>
          <Reveal delay={1} className="border-t border-navy-900/10">
            {faqs.map((f) => (
              <details key={f.q} className="group border-b border-navy-900/10">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-6 py-5 text-left font-display text-xl text-navy-900 marker:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900 [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <ChevronDown className="faq-chevron size-5 shrink-0 text-gold-700" aria-hidden />
                </summary>
                <p className="max-w-xl pb-6 leading-relaxed text-muted">{f.a}</p>
              </details>
            ))}
          </Reveal>
        </div>
      </Container>

      {/* ───────────── 7 · Final call to action ───────────── */}
      <Container className="mt-28 md:mt-40">
        <Reveal className="relative isolate overflow-hidden rounded-[2rem] bg-navy-900 px-6 py-20 text-center text-white sm:px-16 md:py-28">
          <div aria-hidden className="pointer-events-none absolute inset-0 -z-10">
            <div data-parallax="-0.1" className="absolute left-1/2 top-1/2 w-[900px] max-w-none -translate-x-1/2 -translate-y-1/2 text-white/[0.08]">
              <Topography />
            </div>
            <div data-parallax="0.1" className="absolute -bottom-40 left-1/2 size-[420px] -translate-x-1/2 rounded-full bg-gold-500/20 blur-3xl" />
          </div>
          <h2 className="display mx-auto max-w-2xl text-4xl text-white sm:text-6xl">{t("Home.ctaTitle")}</h2>
          <p className="mx-auto mt-5 max-w-md text-lg text-slate-300">{t("Home.ctaBody")}</p>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <ButtonLink href="/vehicles" size="lg" data-magnetic="">
              {t("Hero.bookYourRide")}
            </ButtonLink>
            <Link
              href="/contact"
              data-magnetic=""
              className="inline-flex h-12 items-center justify-center rounded-full border border-white/40 px-7 text-base font-semibold text-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {t("Nav.contact")}
            </Link>
          </div>
        </Reveal>
      </Container>
    </>
  );
}
