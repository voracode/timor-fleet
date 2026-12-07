import { ArrowRight } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/site/motion/Reveal";
import { PageHero } from "@/components/site/PageHero";
import { Badge, ButtonLink, Card, Container, STATUS_TONE } from "@/components/ui";
import { Link, redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/datetime/format";
import { formatUSD } from "@/lib/money";
import { vehicleName } from "@/lib/vehicle-name";
import { getCurrentUser } from "@/server/auth/current-user";
import { getContainer } from "@/server/container";
import { listMyBookings } from "@/server/services/booking";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Account" });
  return { title: t("title") };
}

export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const user = await getCurrentUser();
  if (!user) redirect({ href: { pathname: "/login", query: { next: "/account" } }, locale });
  if (!user) return null;

  const t = await getTranslations();
  const bookings = await listMyBookings(getContainer().db, user);

  return (
    <>
      <PageHero eyebrow={user.name} title={t("Account.title")} />
      <Container className="relative -mt-6 max-w-4xl pb-24 md:-mt-8">
        {bookings.length === 0 ? (
          <Card soft className="p-10 text-center">
            <p className="text-muted">{t("Account.empty")}</p>
            <ButtonLink href="/vehicles" size="lg" className="mt-6">
              {t("Account.findCar")}
              <ArrowRight className="size-4" aria-hidden />
            </ButtonLink>
          </Card>
        ) : (
          <ul className="grid gap-4">
            {bookings.map((b, i) => (
              <Reveal as="li" key={b.id} delay={Math.min(i, 3)}>
                <Link href={`/account/bookings/${b.id}`} className="group block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900">
                  <Card soft className="flex flex-wrap items-center justify-between gap-4 p-6 transition-colors group-hover:border-navy-900/30">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-700">{b.bookingCode}</p>
                      <p className="mt-1.5 truncate font-display text-xl text-navy-900">{vehicleName(b.vehicle.brand, b.vehicle.model)}</p>
                      <p className="mt-1 text-sm text-muted">
                        {formatDateTime(b.startTime, locale, "dateTime")} → {formatDateTime(b.endTime, locale, "dateTime")}
                      </p>
                    </div>
                    <div className="flex items-center gap-5">
                      <div className="text-right">
                        <Badge tone={STATUS_TONE[b.status]}>{t(`Enums.bookingStatus.${b.status}`)}</Badge>
                        <p className="mt-1.5 font-display text-xl font-semibold text-navy-900">{formatUSD(b.amounts.total)}</p>
                      </div>
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-navy-900 text-white transition-colors group-hover:bg-crimson-600">
                        <ArrowRight className="size-4" aria-hidden />
                      </span>
                    </div>
                  </Card>
                </Link>
              </Reveal>
            ))}
          </ul>
        )}
      </Container>
    </>
  );
}
