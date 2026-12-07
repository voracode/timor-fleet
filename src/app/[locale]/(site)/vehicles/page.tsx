import { Settings2, Users } from "lucide-react";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { VehiclePhoto } from "@/components/site/VehiclePhoto";
import { QuickSearch } from "@/components/site/QuickSearch";
import { Alert, Badge, Card, Container, cn } from "@/components/ui";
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
    <Container className="py-10">
      <h1 className="font-display text-3xl font-extrabold text-navy-900 sm:text-4xl">{t("Fleet.title")}</h1>
      <p className="mt-2 text-muted">
        {window ? t("Fleet.availableFor", { start: formatDateTime(window.start, locale as Locale, "dateTime"), end: formatDateTime(window.end, locale as Locale, "dateTime") }) : t("Fleet.subtitleAll")}
      </p>

      <QuickSearch className="mt-6" defaults={defaults} minStart={minPickupInput()} leadMinutes={RENTAL_POLICY.minLeadMinutes} category={category} />

      {errorCode && (
        <Alert tone="danger" className="mt-4">
          {isKnownErrorCode(errorCode) ? t(`Errors.codes.${errorCode}`) : t("Errors.generic")}
        </Alert>
      )}

      {/* Category filter */}
      <nav aria-label={t("Enums.vehicleCategory.SUV.name")} className="mt-8 flex flex-wrap gap-2">
        {[undefined, ...CATEGORIES].map((c) => (
          <Link
            key={c ?? "all"}
            href={{ pathname: "/vehicles", query: { ...rangeQuery, ...(c ? { category: c } : {}) } }}
            aria-current={c === category ? "true" : undefined}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors",
              c === category ? "border-navy-900 bg-navy-900 text-white" : "border-line bg-white text-navy-900 hover:bg-surface",
            )}
          >
            {c ? t(`Enums.vehicleCategory.${c}.name`) : t("Fleet.allCategories")}
          </Link>
        ))}
      </nav>

      {sorted.length === 0 ? (
        <p className="mt-10 text-muted">{t("Catalog.noResults")}</p>
      ) : (
        <ul className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((v) => {
            const available = free ? free.has(v.id) : true;
            const image = parseImages(v.imagesJson)[0];
            const quote = window ? calculateQuote(v, window.start, window.end) : null;
            return (
              <li key={v.id}>
                <Link href={{ pathname: `/vehicles/${v.id}`, query: rangeQuery }} className="group block h-full">
                  <Card className={cn("flex h-full flex-col overflow-hidden transition-shadow group-hover:shadow-lg", !available && "opacity-70")}>
                    <div className="relative aspect-[16/10] bg-slate-50">
                      <VehiclePhoto image={image} sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" fallbackAlt={vehicleName(v.brand, v.model)} className={cn("transition-transform duration-300 group-hover:scale-105", !available && "grayscale")} />
                      <Badge tone="gold" className="absolute left-3 top-3 bg-white/95 text-navy-900 shadow">
                        {t(`Enums.vehicleCategory.${v.category}.name`)}
                      </Badge>
                      {!available && <Badge tone="danger" className="absolute right-3 top-3">{t("Fleet.unavailable")}</Badge>}
                    </div>
                    <div className="flex flex-1 flex-col p-5">
                      <h2 className="font-display text-xl font-bold text-navy-900">{vehicleName(v.brand, v.model)}</h2>
                      <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                        <span className="inline-flex items-center gap-1.5"><Users className="size-4" aria-hidden />{t("Units.seats", { count: v.seatCapacity })}</span>
                        <span className="inline-flex items-center gap-1.5"><Settings2 className="size-4" aria-hidden />{t(`Enums.transmission.${v.transmission}`)}</span>
                      </p>
                      <div className="mt-auto flex items-end justify-between pt-4">
                        <p className="text-sm text-muted">
                          {quote ? (
                            <>
                              <span className="text-2xl font-extrabold text-crimson-700">{formatUSD(quote.totalAmount)}</span>
                              <span className="ml-1">· {t("Units.days", { count: quote.days })}</span>
                            </>
                          ) : (
                            <>
                              {t("Fleet.dailyFrom")} <span className="text-2xl font-extrabold text-crimson-700">{formatUSD(v.basePricePerDay.toString())}</span>/{t("Units.perDay")}
                            </>
                          )}
                        </p>
                        <span className="text-sm font-semibold text-navy-900 group-hover:text-crimson-700">{available ? t("Catalog.viewDetails") : t("Fleet.unavailable")} →</span>
                      </div>
                    </div>
                  </Card>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Container>
  );
}
