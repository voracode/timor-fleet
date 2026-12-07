import { ArrowUpRight, Settings2, Users } from "lucide-react";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Reveal } from "@/components/site/motion/Reveal";
import { PageHero } from "@/components/site/PageHero";
import { VehiclePhoto } from "@/components/site/VehiclePhoto";
import { QuickSearch } from "@/components/site/QuickSearch";
import { Alert, Badge, Container, cn } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { routing, toLocale, type Locale } from "@/i18n/routing";
import { defaultRentalRange, minPickupInput } from "@/lib/datetime/defaults";
import { toDiliInputValue } from "@/lib/datetime/dili";
import { formatDateTime } from "@/lib/datetime/format";
import { isKnownErrorCode } from "@/lib/errors";
import { formatUSD } from "@/lib/money";
import { parseImages } from "@/lib/vehicle-images";
import { vehicleName } from "@/lib/vehicle-name";
import { getContainer } from "@/server/container";
import { findAvailableVehicleIds } from "@/server/services/availability";
import { RENTAL_POLICY, calculateQuote } from "@/server/services/pricing";
import { readWindowParams } from "@/server/services/window";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ start?: string; end?: string; serviceType?: string; category?: string }>;
};

const CATEGORIES = ["ECONOMY", "SUV", "LUXURY", "VAN", "PICKUP"] as const;
type Category = (typeof CATEGORIES)[number];

export async function generateMetadata({ params }: Pick<Props, "params">) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Fleet" });
  return { title: t("title") };
}

export default async function VehiclesPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const sp = await searchParams;

  const t = await getTranslations();
  const { db } = getContainer();

  const category = (CATEGORIES as readonly string[]).includes(sp.category ?? "") ? (sp.category as Category) : undefined;
  const serviceType = sp.serviceType === "WITH_DRIVER" ? "WITH_DRIVER" : "SELF_DRIVE";
  const { window, errorCode } = readWindowParams(sp.start, sp.end);

  const vehicles = await db.vehicle.findMany({
    where: { status: "ACTIVE", ...(category ? { category } : {}) },
    orderBy: [{ basePricePerDay: "asc" }, { brand: "asc" }],
  });
  const free = window ? new Set(await findAvailableVehicleIds(db, { ...window, category })) : null;
  const sorted = free ? [...vehicles].sort((a, b) => Number(free.has(b.id)) - Number(free.has(a.id))) : vehicles;

  const fallback = defaultRentalRange();
  const defaults = {
    start: window ? toDiliInputValue(window.start) : fallback.start,
    end: window ? toDiliInputValue(window.end) : fallback.end,
    serviceType: serviceType as "SELF_DRIVE" | "WITH_DRIVER",
  };
  const rangeQuery = window ? { start: defaults.start, end: defaults.end, serviceType } : {};

  return (
    <>
      <PageHero
        eyebrow={t("Home.fleetEyebrow")}
        title={t("Fleet.title")}
        overlap
        lead={window ? t("Fleet.availableFor", { start: formatDateTime(window.start, locale as Locale, "dateTime"), end: formatDateTime(window.end, locale as Locale, "dateTime") }) : t("Fleet.subtitleAll")}
      />

      <Container className="relative -mt-20 md:-mt-24">
        <QuickSearch defaults={defaults} minStart={minPickupInput()} leadMinutes={RENTAL_POLICY.minLeadMinutes} category={category} />

        {errorCode && (
          <Alert tone="danger" className="mt-4">
            {isKnownErrorCode(errorCode) ? t(`Errors.codes.${errorCode}`) : t("Errors.generic")}
          </Alert>
        )}

        {/* Category filter */}
        <nav aria-label={t("Enums.vehicleCategory.SUV.name")} className="mt-10 flex flex-wrap gap-2">
          {[undefined, ...CATEGORIES].map((c) => (
            <Link
              key={c ?? "all"}
              href={{ pathname: "/vehicles", query: { ...rangeQuery, ...(c ? { category: c } : {}) } }}
              aria-current={c === category ? "true" : undefined}
              className={cn(
                "rounded-full border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900",
                c === category ? "border-navy-900 bg-navy-900 text-white" : "border-navy-900/15 text-navy-900 hover:border-navy-900 hover:bg-navy-900 hover:text-white",
              )}
            >
              {c ? t(`Enums.vehicleCategory.${c}.name`) : t("Fleet.allCategories")}
            </Link>
          ))}
        </nav>

        {sorted.length === 0 ? (
          <p className="mt-12 rounded-3xl border border-dashed border-navy-900/20 p-10 text-center text-muted">{t("Catalog.noResults")}</p>
        ) : (
          <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {sorted.map((v, i) => {
              const available = free ? free.has(v.id) : true;
              const image = parseImages(v.imagesJson)[0];
              const quote = window ? calculateQuote(v, window.start, window.end) : null;
              return (
                <Reveal as="li" key={v.id} delay={i % 3} className="h-full">
                  <Link href={{ pathname: `/vehicles/${v.id}`, query: rangeQuery }} className="group block h-full">
                    <div className={cn("flex h-full flex-col overflow-clip rounded-3xl border border-navy-900/10 bg-white", !available && "opacity-70")}>
                      <div className="relative aspect-[4/3] overflow-clip bg-slate-100">
                        <VehiclePhoto image={image} sizes="(min-width: 1024px) 31vw, (min-width: 640px) 46vw, 100vw" fallbackAlt={vehicleName(v.brand, v.model)} className={cn(!available && "grayscale")} />
                        {!available && <Badge tone="danger" className="absolute right-4 top-4">{t("Fleet.unavailable")}</Badge>}
                      </div>
                      <div className="flex flex-1 flex-col p-6">
                        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-700">{t(`Enums.vehicleCategory.${v.category}.name`)}</p>
                        <h2 className="mt-2 font-display text-2xl text-navy-900">{vehicleName(v.brand, v.model)}</h2>
                        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                          <span className="inline-flex items-center gap-1.5"><Users className="size-4" aria-hidden />{t("Units.seats", { count: v.seatCapacity })}</span>
                          <span className="inline-flex items-center gap-1.5"><Settings2 className="size-4" aria-hidden />{t(`Enums.transmission.${v.transmission}`)}</span>
                        </p>
                        <div className="mt-auto pt-6">
                        <div className="flex items-end justify-between border-t border-navy-900/10 pt-5">
                          <p className="text-sm text-muted">
                            {quote ? (
                              <>
                                <span className="font-display text-2xl font-semibold text-navy-900">{formatUSD(quote.totalAmount)}</span>
                                <span className="ml-1">· {t("Units.days", { count: quote.days })}</span>
                              </>
                            ) : (
                              <>
                                {t("Fleet.dailyFrom")} <span className="font-display text-2xl font-semibold text-navy-900">{formatUSD(v.basePricePerDay.toString())}</span>/{t("Units.perDay")}
                              </>
                            )}
                          </p>
                          <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full bg-navy-900 text-white transition-colors", available ? "group-hover:bg-crimson-600" : "bg-slate-400")}>
                            <ArrowUpRight className="size-4" aria-hidden />
                          </span>
                        </div>
                        </div>
                      </div>
                    </div>
                  </Link>
                </Reveal>
              );
            })}
          </ul>
        )}
      </Container>
      <div className="pb-24" />
    </>
  );
}
