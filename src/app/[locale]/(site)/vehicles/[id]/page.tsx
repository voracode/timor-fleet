import { CalendarCheck, CheckCircle2, Clock, Settings2, ShieldCheck, Users, XCircle } from "lucide-react";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DateTimeField } from "@/components/site/DateTimeField";
import { VehiclePhoto } from "@/components/site/VehiclePhoto";
import { Alert, Badge, ButtonLink, Button, Card, Container, Field, Input, Select, cn } from "@/components/ui";
import { Link, getPathname } from "@/i18n/navigation";
import { routing, type Locale } from "@/i18n/routing";
import { defaultRentalRange, minPickupInput } from "@/lib/datetime/defaults";
import { computeEffectiveEnd, toDiliInputValue } from "@/lib/datetime/dili";
import { formatDateTime } from "@/lib/datetime/format";
import { isKnownErrorCode } from "@/lib/errors";
import { localized } from "@/lib/i18n/localized";
import { formatUSD } from "@/lib/money";
import { parseImages } from "@/lib/vehicle-images";
import { vehicleName } from "@/lib/vehicle-name";
import { getContainer } from "@/server/container";
import { findAvailableVehicleIds } from "@/server/services/availability";
import { RENTAL_POLICY, calculateQuote } from "@/server/services/pricing";
import { readWindowParams } from "@/server/services/window";

type Props = {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ start?: string; end?: string; serviceType?: string }>;
};

async function loadVehicle(id: string) {
  if (!z.string().uuid().safeParse(id).success) return null;
  const v = await getContainer().db.vehicle.findUnique({ where: { id } });
  return v && v.status !== "RETIRED" ? v : null;
}

export async function generateMetadata({ params }: Pick<Props, "params">) {
  const { id } = await params;
  const v = await loadVehicle(id);
  return { title: v ? vehicleName(v.brand, v.model) : undefined };
}

export default async function VehicleDetailPage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const sp = await searchParams;

  const vehicle = await loadVehicle(id);
  if (!vehicle) notFound();

  const t = await getTranslations();
  const { db } = getContainer();
  const serviceType = sp.serviceType === "WITH_DRIVER" ? "WITH_DRIVER" : "SELF_DRIVE";
  const { window, errorCode } = readWindowParams(sp.start, sp.end);

  const available = window ? (await findAvailableVehicleIds(db, { ...window, vehicleId: vehicle.id })).length === 1 : null;
  const quote = window ? calculateQuote(vehicle, window.start, window.end) : null;
  const images = parseImages(vehicle.imagesJson);
  const description = localized(vehicle.descriptionI18n, locale as Locale);
  const terms = localized(vehicle.termsI18n, locale as Locale);

  const fallback = defaultRentalRange();
  const startValue = window ? toDiliInputValue(window.start) : fallback.start;
  const endValue = window ? toDiliInputValue(window.end) : fallback.end;
  const formAction = getPathname({ href: `/vehicles/${vehicle.id}`, locale });
  const checkoutQuery = { vehicle: vehicle.id, start: startValue, end: endValue, serviceType };

  const specs: Array<[string, string]> = [
    [t("Vehicle.category"), t(`Enums.vehicleCategory.${vehicle.category}.name`)],
    [t("Vehicle.transmission"), t(`Enums.transmission.${vehicle.transmission}`)],
    [t("Vehicle.seats"), String(vehicle.seatCapacity)],
    [t("Vehicle.year"), String(vehicle.year)],
  ];

  return (
    <Container className="py-8 pb-28 lg:pb-8">
      <Link href="/vehicles" className="text-sm font-semibold text-muted hover:text-navy-900">
        ← {t("Vehicle.back")}
      </Link>

      <div className="mt-4 grid gap-10 lg:grid-cols-[1.4fr_1fr]">
        {/* Left: photos + details */}
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl font-extrabold text-navy-900 sm:text-4xl">{vehicleName(vehicle.brand, vehicle.model)}</h1>
            <Badge tone="gold">{t(`Enums.vehicleCategory.${vehicle.category}.name`)}</Badge>
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5"><Users className="size-4" aria-hidden />{t("Units.seats", { count: vehicle.seatCapacity })}</span>
            <span className="inline-flex items-center gap-1.5"><Settings2 className="size-4" aria-hidden />{t(`Enums.transmission.${vehicle.transmission}`)}</span>
          </p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            {images.length === 0 && (
              <div className="relative aspect-[16/10] overflow-hidden rounded-2xl sm:col-span-2">
                <VehiclePhoto sizes="100vw" fallbackAlt={vehicleName(vehicle.brand, vehicle.model)} />
              </div>
            )}
            {images.map((img, i) => {
              // The first photo is large; a lone last thumbnail also spans the row so the grid never has a hole.
              const wide = i === 0 || (i === images.length - 1 && (images.length - 1) % 2 === 1);
              return (
              <figure key={img.key} className={cn(wide && "sm:col-span-2")}>
                <div className={cn("relative overflow-hidden rounded-2xl bg-slate-50 ring-1 ring-black/5", wide ? "aspect-[16/9]" : "aspect-[16/10]")}>
                  <VehiclePhoto image={img} priority={i === 0} sizes={wide ? "(min-width: 1024px) 58vw, 100vw" : "(min-width: 1024px) 29vw, 50vw"} fallbackAlt={vehicleName(vehicle.brand, vehicle.model)} />
                </div>
                <figcaption className="mt-1.5 text-xs text-slate-500">
                  <a href={img.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
                    {t("Vehicle.photoBy", { author: img.credit, license: img.license })}
                  </a>
                  {img.changes && <span> · {t("Vehicle.photoChanges", { changes: img.changes })}</span>}
                </figcaption>
              </figure>
              );
            })}
          </div>

          {description && (
            <section className="mt-8">
              <h2 className="font-display text-xl font-bold text-navy-900">{t("Vehicle.about")}</h2>
              <p className="mt-2 leading-relaxed text-slate-700">{description}</p>
            </section>
          )}

          <section className="mt-8">
            <h2 className="font-display text-xl font-bold text-navy-900">{t("Vehicle.specs")}</h2>
            <dl className="mt-3 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-line bg-line sm:grid-cols-4">
              {specs.map(([k, v]) => (
                <div key={k} className="bg-white p-4">
                  <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{k}</dt>
                  <dd className="mt-1 font-semibold text-navy-900">{v}</dd>
                </div>
              ))}
            </dl>
          </section>

          {terms && (
            <section className="mt-8">
              <h2 className="font-display text-xl font-bold text-navy-900">{t("Vehicle.terms")}</h2>
              <p className="mt-2 text-sm leading-relaxed text-slate-700">{terms}</p>
            </section>
          )}
        </div>

        {/* Right: dates + price calculator */}
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card className="p-5">
            <form action={formAction} method="get" className="grid gap-3">
              <h2 className="font-display text-lg font-bold text-navy-900">{t("Vehicle.yourDates")}</h2>
              <Field label={t("Search.startDateTime")} htmlFor="start">
                <DateTimeField id="start" name="start" required min={minPickupInput()} defaultValue={startValue} />
              </Field>
              <Field label={t("Search.endDateTime")} htmlFor="end">
                <DateTimeField id="end" name="end" required min={startValue} defaultValue={endValue} />
              </Field>
              <Field label={t("Search.serviceType")} htmlFor="serviceType">
                <Select id="serviceType" name="serviceType" className="h-12" defaultValue={serviceType}>
                  <option value="SELF_DRIVE">{t("Enums.serviceType.SELF_DRIVE")}</option>
                  <option value="WITH_DRIVER">{t("Enums.serviceType.WITH_DRIVER")}</option>
                </Select>
              </Field>
              <Button type="submit" variant="outline">{t("Vehicle.update")}</Button>
              <p className="text-xs text-muted">{t("Search.timezoneNote")}</p>
            </form>

            {errorCode && (
              <Alert tone="danger" className="mt-4">
                {isKnownErrorCode(errorCode) ? t(`Errors.codes.${errorCode}`) : t("Errors.generic")}
              </Alert>
            )}

            <div className="mt-5 border-t border-line pt-5">
              {!quote || !window ? (
                <p className="text-sm text-muted">{t("Vehicle.pickDates")}</p>
              ) : (
                <>
                  <p className={cn("mb-4 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-semibold", available ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800")}>
                    {available ? <CheckCircle2 className="size-4" aria-hidden /> : <XCircle className="size-4" aria-hidden />}
                    {available ? t("Vehicle.available") : t("Vehicle.notAvailable")}
                  </p>

                  <h3 className="font-display text-lg font-bold text-navy-900">{t("Vehicle.priceBreakdown")}</h3>
                  <dl className="mt-3 space-y-2 text-sm">
                    <Row label={t("Vehicle.rental", { days: quote.days, rate: formatUSD(quote.dailyRate) })} value={formatUSD(quote.baseAmount)} />
                    <Row label={t("Vehicle.extraFees")} value={formatUSD(quote.extraFees)} muted />
                    <div className="flex items-baseline justify-between border-t border-line pt-3">
                      <dt className="font-bold text-navy-900">{t("Vehicle.rentalTotal")}</dt>
                      <dd className="text-2xl font-extrabold text-crimson-700">{formatUSD(quote.totalAmount)}</dd>
                    </div>
                    <Row label={t("Vehicle.deposit")} value={formatUSD(quote.depositAmount)} muted />
                  </dl>
                  <p className="mt-2 text-xs text-muted">{t("Vehicle.depositNote")}</p>

                  <ul className="mt-5 space-y-2 text-xs text-slate-600">
                    <li className="flex gap-2"><Clock className="mt-0.5 size-4 shrink-0 text-gold-500" aria-hidden />
                      <span><strong>{t("Vehicle.overtime")}:</strong> {t("Vehicle.overtimeValue", { rate: formatUSD(quote.overtimeRatePerHour), minutes: RENTAL_POLICY.overtimeGraceMinutes })}</span></li>
                    <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-gold-500" aria-hidden />
                      <span><strong>{t("Vehicle.policyTitle")}:</strong> {t("Vehicle.policyFree", { hours: RENTAL_POLICY.freeCancellationHoursBeforePickup })} {t("Vehicle.policyLead", { minutes: RENTAL_POLICY.minLeadMinutes })}</span></li>
                    <li className="flex gap-2"><CalendarCheck className="mt-0.5 size-4 shrink-0 text-gold-500" aria-hidden />
                      <span>{t("Vehicle.bufferInfo", { hours: vehicle.bufferHours })} ({formatDateTime(computeEffectiveEnd(window.end, vehicle.bufferHours), locale as Locale, "dateTime")})</span></li>
                  </ul>

                  {available ? (
                    <ButtonLink href={{ pathname: "/checkout", query: checkoutQuery }} size="lg" className="mt-6 w-full">
                      {t("Vehicle.bookThis")}
                    </ButtonLink>
                  ) : (
                    <Button size="lg" className="mt-6 w-full" disabled>
                      {t("Vehicle.notAvailable")}
                    </Button>
                  )}
                </>
              )}
            </div>
          </Card>
        </aside>
      </div>

      {/* Phones and tablets: the price and the booking button stay in reach while reading the details. */}
      {quote && available && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-navy-900/10 bg-ivory/90 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md lg:hidden print:hidden">
          <div className="mx-auto flex max-w-xl items-center justify-between gap-4">
            <p className="leading-tight">
              <span className="block text-xs text-muted">{t("Vehicle.rentalTotal")}</span>
              <span className="font-display text-2xl font-semibold text-crimson-700">{formatUSD(quote.totalAmount)}</span>
            </p>
            <ButtonLink href={{ pathname: "/checkout", query: checkoutQuery }} size="md" className="shrink-0">
              {t("Vehicle.bookThis")}
            </ButtonLink>
          </div>
        </div>
      )}
    </Container>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4", muted && "text-muted")}>
      <dt>{label}</dt>
      <dd className="font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
