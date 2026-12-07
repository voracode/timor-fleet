import { ArrowRight } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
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
    <Container className="max-w-4xl py-10">
      <h1 className="font-display text-3xl font-extrabold text-navy-900 sm:text-4xl">{t("Account.title")}</h1>

      {bookings.length === 0 ? (
        <Card className="mt-8 p-10 text-center">
          <p className="text-muted">{t("Account.empty")}</p>
          <ButtonLink href="/vehicles" className="mt-5">{t("Account.findCar")}</ButtonLink>
        </Card>
      ) : (
        <ul className="mt-8 grid gap-4">
          {bookings.map((b) => (
            <li key={b.id}>
              <Link href={`/account/bookings/${b.id}`} className="group block">
                <Card className="flex flex-wrap items-center justify-between gap-4 p-5 transition-shadow group-hover:shadow-md">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">{b.bookingCode}</p>
                    <p className="mt-0.5 truncate font-display text-lg font-bold text-navy-900">{vehicleName(b.vehicle.brand, b.vehicle.model)}</p>
                    <p className="mt-0.5 text-sm text-muted">
                      {formatDateTime(b.startTime, locale, "dateTime")} → {formatDateTime(b.endTime, locale, "dateTime")}
                    </p>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <Badge tone={STATUS_TONE[b.status]}>{t(`Enums.bookingStatus.${b.status}`)}</Badge>
                      <p className="mt-1 font-bold text-crimson-700">{formatUSD(b.amounts.total)}</p>
                    </div>
                    <ArrowRight className="size-5 text-slate-400 transition-transform group-hover:translate-x-1" aria-hidden />
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Container>
  );
}
