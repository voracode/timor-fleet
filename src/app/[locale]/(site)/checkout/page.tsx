import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { CheckoutFlow } from "@/components/checkout/CheckoutFlow";
import { PageHero } from "@/components/site/PageHero";
import { Alert, ButtonLink, Container } from "@/components/ui";
import { routing, toLocale } from "@/i18n/routing";
import { isKnownErrorCode } from "@/lib/errors";
import { parseImages } from "@/lib/vehicle-images";
import { vehicleName } from "@/lib/vehicle-name";
import { getCurrentUser } from "@/server/auth/current-user";
import { getContainer } from "@/server/container";
import { findAvailableVehicleIds } from "@/server/services/availability";
import { calculateQuote } from "@/server/services/pricing";
import { readWindowParams } from "@/server/services/window";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ vehicle?: string; start?: string; end?: string; serviceType?: string }>;
};

export async function generateMetadata({ params }: Pick<Props, "params">) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Checkout" });
  return { title: t("title") };
}

export default async function CheckoutPage({ params, searchParams }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const sp = await searchParams;

  const t = await getTranslations();
  const { db } = getContainer();

  if (!sp.vehicle || !z.string().uuid().safeParse(sp.vehicle).success) notFound();
  const vehicle = await db.vehicle.findUnique({ where: { id: sp.vehicle } });
  if (!vehicle || vehicle.status !== "ACTIVE") notFound();

  const serviceType = sp.serviceType === "WITH_DRIVER" ? "WITH_DRIVER" : "SELF_DRIVE";
  const { window, errorCode } = readWindowParams(sp.start, sp.end);
  const backHref = { pathname: `/vehicles/${vehicle.id}`, query: { start: sp.start ?? "", end: sp.end ?? "", serviceType } };

  const user = await getCurrentUser();

  // A customer reloading the page mid-checkout resumes their own booking instead of hitting "not available".
  const resumable =
    user?.role === "CUSTOMER" && sp.start && sp.end
      ? await db.booking.findFirst({
          where: {
            customerId: user.id,
            vehicleId: vehicle.id,
            ...(window ? { startTime: window.start, endTime: window.end } : {}),
            OR: [{ status: "PENDING_PAYMENT", lockExpiresAt: { gt: new Date() } }, { status: { in: ["WAITING_VERIFICATION", "CONFIRMED"] } }],
          },
          orderBy: { createdAt: "desc" },
          select: { id: true, bookingCode: true, status: true, lockExpiresAt: true, startTime: true, endTime: true },
        })
      : null;

  const range = window ?? (resumable ? { start: resumable.startTime, end: resumable.endTime } : null);
  const available = range && !resumable ? (await findAvailableVehicleIds(db, { ...range, vehicleId: vehicle.id })).length === 1 : true;

  const problem = !range ? (errorCode ?? "INVALID_DATE") : !available ? "VEHICLE_UNAVAILABLE" : null;
  if (problem || !range) {
    const code = problem ?? "INVALID_DATE";
    return (
      <Container className="max-w-2xl py-14">
        <Alert tone="danger">{isKnownErrorCode(code) ? t(`Errors.codes.${code}`) : t("Errors.generic")}</Alert>
        <ButtonLink href={backHref} variant="outline" className="mt-6">
          ← {t("Vehicle.back")}
        </ButtonLink>
      </Container>
    );
  }

  const profile = user?.role === "CUSTOMER" ? await db.customerProfile.findUnique({ where: { userId: user.id }, select: { ktpObjectKey: true, simObjectKey: true, isVerified: true } }) : null;
  const quote = calculateQuote(vehicle, range.start, range.end);
  const toInput = (d: Date) => d.toISOString();

  return (
    <>
    <PageHero eyebrow={vehicleName(vehicle.brand, vehicle.model)} title={t("Checkout.title")} />
    <Container className="relative -mt-6 pb-24 md:-mt-8">
      <div>
        <CheckoutFlow
          vehicle={{ id: vehicle.id, name: vehicleName(vehicle.brand, vehicle.model), image: parseImages(vehicle.imagesJson)[0] }}
          params={{ start: sp.start ?? "", end: sp.end ?? "", serviceType }}
          window={{ start: toInput(range.start), end: toInput(range.end) }}
          quote={{ days: quote.days, totalAmount: quote.totalAmount, depositAmount: quote.depositAmount, baseAmount: quote.baseAmount, extraFees: quote.extraFees }}
          user={user ? { id: user.id, name: user.name, role: user.role } : null}
          kyc={{ submitted: Boolean(profile?.ktpObjectKey && profile.simObjectKey), verified: profile?.isVerified ?? false }}
          resume={resumable ? { id: resumable.id, bookingCode: resumable.bookingCode, status: resumable.status, lockExpiresAt: resumable.lockExpiresAt?.toISOString() ?? null } : null}
          bankInfo={process.env.BANK_ACCOUNT_INFO?.trim() || null}
          stripeKey={process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim() || null}
        />
      </div>
    </Container>
    </>
  );
}
