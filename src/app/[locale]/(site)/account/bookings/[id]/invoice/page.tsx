import Image from "next/image";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PrintButton } from "@/components/site/PrintButton";
import { Container } from "@/components/ui";
import { Link, redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { rentalDays } from "@/lib/datetime/dili";
import { formatDateTime } from "@/lib/datetime/format";
import { formatUSD, fromCents, toCents } from "@/lib/money";
import { vehicleName } from "@/lib/vehicle-name";
import { getCurrentUser } from "@/server/auth/current-user";
import { getContainer } from "@/server/container";
import { ApiError } from "@/server/http";
import { getBookingView } from "@/server/services/booking";

export const metadata = { robots: { index: false } };

/**
 * Printable digital invoice. It is rendered in the CUSTOMER'S PREFERRED LANGUAGE (users.preferred_locale),
 * not the language of the page they happen to be browsing, so what they download matches their account.
 * Use the browser's "Save as PDF" from the Print button.
 */
export default async function InvoicePage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale: rawLocale, id } = await params;
  const locale = toLocale(rawLocale);
  setRequestLocale(locale);
  if (!z.string().uuid().safeParse(id).success) notFound();

  const user = await getCurrentUser();
  if (!user) redirect({ href: { pathname: "/login", query: { next: `/account/bookings/${id}/invoice` } }, locale });
  if (!user) return null;

  const { db } = getContainer();
  let b;
  try {
    b = await getBookingView(db, id, user);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) notFound();
    throw err;
  }

  const owner = await db.user.findUniqueOrThrow({ where: { id: (await db.booking.findUniqueOrThrow({ where: { id }, select: { customerId: true } })).customerId }, select: { name: true, email: true, phone: true, preferredLocale: true } });
  const lang = owner.preferredLocale;
  const t = await getTranslations({ locale: lang });
  const ti = await getTranslations({ locale: lang, namespace: "Invoice" });

  const days = rentalDays(new Date(b.startTime), new Date(b.endTime));
  const paid = b.payments.filter((p) => p.status === "PAID" && p.type !== "DEPOSIT" && p.type !== "REFUND").reduce((s, p) => s + toCents(p.amount), 0) - b.payments.filter((p) => p.status === "PAID" && p.type === "REFUND").reduce((s, p) => s + toCents(p.amount), 0);
  const balance = Math.max(0, toCents(b.amounts.total) - paid);
  const lines: Array<[string, string]> = [
    [ti("rental", { days: t("Units.days", { count: days }) }), formatUSD(b.amounts.base)],
    ...(toCents(b.amounts.extraFees) > 0 ? ([[ti("extraFees", {}), formatUSD(b.amounts.extraFees)]] as Array<[string, string]>) : []),
    ...(toCents(b.amounts.overtime) > 0 ? ([[ti("overtime", { hours: "" }).replace(/\(\s*h\)/, "").trim(), formatUSD(b.amounts.overtime)]] as Array<[string, string]>) : []),
  ];

  return (
    <Container className="max-w-3xl py-10 print:max-w-none print:p-0">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <Link href={`/account/bookings/${id}`} className="text-sm font-semibold text-muted hover:text-navy-900">← {t("Account.booking")}</Link>
        <PrintButton label={ti("print")} />
      </div>

      <article lang={lang} className="rounded-2xl border border-line bg-white p-8 shadow-sm print:border-0 print:p-0 print:shadow-none">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
          <Image src="/brand/logo-full.png" alt="Timor Fleet" width={1591} height={242} className="h-12 w-auto" />
          <div className="text-right">
            <h1 className="font-display text-3xl font-extrabold text-navy-900">{ti("title")}</h1>
            <p className="mt-1 text-sm text-muted">{ti("number")} <strong className="text-navy-900">{b.bookingCode}</strong></p>
            <p className="text-sm text-muted">{ti("issued")}: {formatDateTime(new Date(), lang, "date")}</p>
          </div>
        </header>

        <section className="grid gap-6 border-b border-line py-6 sm:grid-cols-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{ti("billedTo")}</h2>
            <p className="mt-1 font-semibold text-navy-900">{owner.name}</p>
            <p className="text-sm text-slate-700">{owner.email}</p>
            <p className="text-sm text-slate-700">{owner.phone}</p>
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">{ti("vehicle")}</h2>
            <p className="mt-1 font-semibold text-navy-900">{vehicleName(b.vehicle.brand, b.vehicle.model)} {b.vehicle.plateNumber ? `· ${b.vehicle.plateNumber}` : ""}</p>
            <h2 className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">{ti("period")}</h2>
            <p className="text-sm text-slate-700">{formatDateTime(b.startTime, lang, "dateTime")} → {formatDateTime(b.endTime, lang, "dateTime")}</p>
            <p className="text-sm text-slate-700">{t(`Enums.serviceType.${b.serviceType}`)}</p>
          </div>
        </section>

        <table className="mt-6 w-full text-sm">
          <thead>
            <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
              <th className="py-2 font-semibold">{ti("description")}</th>
              <th className="py-2 text-right font-semibold">{ti("amount")}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(([label, value]) => (
              <tr key={label} className="border-b border-line/70"><td className="py-2.5">{label}</td><td className="py-2.5 text-right tabular-nums">{value}</td></tr>
            ))}
            <tr><td className="pt-4 text-base font-bold text-navy-900">{ti("total")}</td><td className="pt-4 text-right text-xl font-extrabold text-crimson-700 tabular-nums">{formatUSD(b.amounts.total)}</td></tr>
            <tr><td className="pt-2 text-slate-700">{ti("paid")}</td><td className="pt-2 text-right tabular-nums">{formatUSD(fromCents(paid))}</td></tr>
            <tr><td className="pt-1 font-semibold text-navy-900">{ti("balance")}</td><td className="pt-1 text-right font-semibold tabular-nums">{formatUSD(fromCents(balance))}</td></tr>
          </tbody>
        </table>

        {b.payments.length > 0 && (
          <ul className="mt-6 space-y-1 text-xs text-muted">
            {b.payments.map((p) => (
              <li key={p.id}>
                {t(`Enums.paymentType.${p.type}`)} · {t(`Enums.paymentMethod.${p.method}`)} · {t(`Enums.paymentStatus.${p.status}`)} · {formatUSD(p.amount)}{p.paidAt ? ` · ${formatDateTime(p.paidAt, lang, "dateTime")}` : ""}
              </li>
            ))}
          </ul>
        )}

        <p className="mt-6 text-xs text-muted">{ti("depositHeld")}: {formatUSD(b.amounts.deposit)}</p>
        <footer className="mt-8 border-t border-line pt-4 text-xs text-muted">
          <p>{ti("timezone")}</p>
          <p className="mt-1 font-semibold text-navy-900">{ti("thanks")}</p>
        </footer>
      </article>
    </Container>
  );
}
