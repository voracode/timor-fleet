import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { HandoverForm } from "@/components/dashboard/HandoverForm";
import { TripButton } from "@/components/dashboard/TripButton";
import { Alert, Badge, Card, STATUS_TONE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/datetime/format";
import { vehicleName } from "@/lib/vehicle-name";
import { requireDriver } from "@/server/auth/guards";
import { getContainer } from "@/server/container";
import { RENTAL_POLICY } from "@/server/services/pricing";

const NEXT_STEP = { ASSIGNED: "EN_ROUTE", EN_ROUTE: "PICKED_UP", PICKED_UP: "COMPLETED" } as const;

/** One trip: status buttons and, when due, the check-out / check-in handover (odometer, photos, signature). */
export default async function DriverTripPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale: rawLocale, id } = await params;
  const locale = toLocale(rawLocale);
  setRequestLocale(locale);
  const user = await requireDriver(locale, `/driver/trips/${id}`);
  if (!z.string().uuid().safeParse(id).success) notFound();

  const b = await getContainer().db.booking.findUnique({
    where: { id },
    include: { vehicle: true, customer: { select: { name: true, phone: true } }, handovers: { where: { type: "CHECK_OUT" } } },
  });
  const staff = user.role === "ADMIN" || user.role === "OWNER";
  if (!b || (!staff && b.driverId !== user.id)) notFound();

  const t = await getTranslations("Driver");
  const te = await getTranslations("Enums");
  const handoverType = b.status === "CONFIRMED" ? ("CHECK_OUT" as const) : b.status === "ONGOING" ? ("CHECK_IN" as const) : null;
  const step = b.tripStatus ?? "ASSIGNED";
  const next = step in NEXT_STEP ? NEXT_STEP[step as keyof typeof NEXT_STEP] : null;

  return (
    <div className="grid gap-5">
      <Link href="/driver" className="text-sm font-semibold text-muted hover:text-navy-900">← {t("title")}</Link>
      <Card className="grid gap-2 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{b.bookingCode}</p>
            <h1 className="font-display text-xl font-bold text-navy-900">{vehicleName(b.vehicle.brand, b.vehicle.model)}</h1>
            <p className="text-sm text-muted">{b.customer.name} · {b.customer.phone}</p>
          </div>
          <div className="text-right"><Badge tone={STATUS_TONE[b.status]}>{te(`bookingStatus.${b.status}`)}</Badge><p className="mt-1"><Badge tone="info">{te(`tripStatus.${step}`)}</Badge></p></div>
        </div>
        <p className="text-sm">{t("pickupAt", { time: formatDateTime(b.startTime, locale, "dateTime") })}</p>
        <p className="text-sm text-muted">{t("returnAt", { time: formatDateTime(b.endTime, locale, "dateTime") })}</p>
        {next && b.serviceType === "WITH_DRIVER" && ["CONFIRMED", "ONGOING"].includes(b.status) && <div className="mt-2"><TripButton bookingId={b.id} next={next} /></div>}
      </Card>

      {handoverType ? (
        <Card className="p-5">
          <HandoverForm
            bookingId={b.id}
            type={handoverType}
            baseOdometer={handoverType === "CHECK_IN" ? (b.handovers[0]?.odometer ?? b.vehicle.currentOdometer) : b.vehicle.currentOdometer}
            scheduledEnd={b.endTime.toISOString()}
            overtimeRatePerHour={b.vehicle.overtimePricePerHour.toString()}
            graceMinutes={RENTAL_POLICY.overtimeGraceMinutes}
            canOverride={staff}
          />
        </Card>
      ) : (
        <Alert tone="info">{te(`bookingStatus.${b.status}`)}</Alert>
      )}
    </div>
  );
}
