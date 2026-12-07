import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Card, Container } from "@/components/ui";
import { toLocale } from "@/i18n/routing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Pages" });
  return { title: t("contactTitle") };
}

export default async function ContactPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations();
  const rows = [
    { icon: Phone, label: t("Pages.contactPhone"), value: "+670 7700 0000" },
    { icon: Mail, label: t("Pages.contactEmail"), value: "hello@timorfleet.example" },
    { icon: MapPin, label: t("Pages.contactAddress"), value: t("Footer.address") },
    { icon: Clock, label: t("Pages.contactHours"), value: t("Pages.contactHoursValue") },
  ];
  return (
    <Container className="max-w-3xl py-14">
      <h1 className="font-display text-4xl font-extrabold text-navy-900">{t("Pages.contactTitle")}</h1>
      <p className="mt-3 text-lg text-slate-700">{t("Pages.contactLead")}</p>
      <Card className="mt-8 divide-y divide-line">
        {rows.map(({ icon: Icon, label, value }) => (
          <div key={label} className="flex items-center gap-4 p-5">
            <span className="flex size-11 items-center justify-center rounded-full bg-crimson-600/10 text-crimson-700">
              <Icon className="size-5" aria-hidden />
            </span>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
              <p className="font-semibold text-navy-900">{value}</p>
            </div>
          </div>
        ))}
      </Card>
    </Container>
  );
}
