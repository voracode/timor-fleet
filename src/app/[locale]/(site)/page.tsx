import { CalendarCheck, Coins, Headset, Wrench } from "lucide-react";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { VehiclePhoto } from "@/components/site/VehiclePhoto";
import { QuickSearch } from "@/components/site/QuickSearch";
import { ButtonLink, Card, Container, SectionHeading } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { defaultRentalRange, minPickupInput } from "@/lib/datetime/defaults";
import { formatUSD } from "@/lib/money";
import { parseImages } from "@/lib/vehicle-images";
import { getContainer } from "@/server/container";
import { RENTAL_POLICY } from "@/server/services/pricing";

type Props = { params: Promise<{ locale: string }> };

const CATEGORY_ORDER = ["ECONOMY", "SUV", "LUXURY", "VAN", "PICKUP"] as const;

export default async function HomePage({ params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const { db } = getContainer();
  const vehicles = await db.vehicle.findMany({
    where: { status: "ACTIVE" },
    orderBy: { basePricePerDay: "asc" },
    select: { id: true, brand: true, model: true, category: true, basePricePerDay: true, imagesJson: true },
  });

  const categories = CATEGORY_ORDER.flatMap((category) => {
    const inCat = vehicles.filter((v) => v.category === category);
    if (inCat.length === 0) return [];
    const withPhoto = inCat.find((v) => parseImages(v.imagesJson).length > 0) ?? inCat[0]!;
    return [{ category, from: inCat[0]!.basePricePerDay.toString(), image: parseImages(withPhoto.imagesJson)[0] }];
  });

  const heroVehicle = vehicles.find((v) => v.model.includes("Pajero") && parseImages(v.imagesJson).length > 0) ?? vehicles.find((v) => parseImages(v.imagesJson).length > 0);
  const heroImage = heroVehicle ? parseImages(heroVehicle.imagesJson)[0] : undefined;

  const range = defaultRentalRange();
  const trust = [
    { icon: Wrench, label: t("Trust.wellMaintained") },
    { icon: Coins, label: t("Trust.affordableRates") },
    { icon: CalendarCheck, label: t("Trust.easyBooking") },
    { icon: Headset, label: t("Trust.support") },
  ];

  return (
    <>
      {/* Hero */}
      <section className="bg-gradient-to-b from-slate-100 to-slate-200/70">
        <Container className="grid items-center gap-10 pb-24 pt-12 md:grid-cols-2 md:pb-28 md:pt-16">
          <div>
            <h1 className="font-display text-4xl font-extrabold leading-[1.1] text-navy-900 sm:text-5xl lg:text-6xl">{t("Hero.title")}</h1>
            <p className="mt-4 text-lg text-slate-700">{t("Brand.tagline")}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/vehicles" size="lg">
                {t("Hero.bookYourRide")}
              </ButtonLink>
              <ButtonLink href="/vehicles" variant="outline" size="lg">
                {t("Hero.exploreFleet")}
              </ButtonLink>
            </div>
          </div>
          <div>
            <div className="relative aspect-[16/10] overflow-hidden rounded-3xl bg-white shadow-2xl shadow-navy-900/15 ring-1 ring-black/5">
              <VehiclePhoto image={heroImage} sizes="(min-width: 768px) 50vw, 100vw" priority fallbackAlt={t("Brand.name")} />
            </div>
            {heroImage && (
              <p className="mt-2 text-right text-xs text-slate-500">
                {t("Vehicle.photoBy", { author: heroImage.credit, license: heroImage.license })}
              </p>
            )}
          </div>
        </Container>
      </section>

      {/* Floating quick search */}
      <Container className="relative z-10 -mt-14">
        <QuickSearch floating defaults={{ ...range, serviceType: "SELF_DRIVE" }} minStart={minPickupInput()} leadMinutes={RENTAL_POLICY.minLeadMinutes} />
      </Container>

      {/* Categories */}
      <Container className="mt-16">
        <SectionHeading eyebrow={t("Catalog.eyebrow")} title={t("Catalog.title")} />
        <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
          {categories.map(({ category, from, image }) => (
            <li key={category}>
              <Link href={{ pathname: "/vehicles", query: { category } }} className="group block h-full">
                <Card className="h-full overflow-hidden transition-shadow group-hover:shadow-lg">
                  <div className="relative aspect-[4/3] bg-slate-50">
                    <VehiclePhoto image={image} sizes="(min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw" fallbackAlt={t(`Enums.vehicleCategory.${category}.name`)} className="transition-transform duration-300 group-hover:scale-105" />
                  </div>
                  <div className="p-5 text-center">
                    <h3 className="font-display text-lg font-bold text-navy-900">{t(`Enums.vehicleCategory.${category}.name`)}</h3>
                    <p className="mt-1 min-h-10 text-sm text-muted">{t(`Enums.vehicleCategory.${category}.description`)}</p>
                    <p className="mt-3 text-sm text-muted">
                      {t("Catalog.from")} <span className="text-lg font-bold text-crimson-700">{formatUSD(from)}</span>/{t("Units.perDay")}
                    </p>
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      </Container>

      {/* Trust bar */}
      <Container className="mt-14">
        <ul className="grid grid-cols-2 gap-y-6 rounded-2xl bg-navy-900 px-4 py-7 text-center text-white md:grid-cols-4 md:divide-x md:divide-white/15">
          {trust.map(({ icon: Icon, label }) => (
            <li key={label} className="flex flex-col items-center gap-2 px-3">
              <Icon className="size-7 text-gold-500" aria-hidden />
              <span className="text-sm font-semibold leading-snug">{label}</span>
            </li>
          ))}
        </ul>
      </Container>
    </>
  );
}
