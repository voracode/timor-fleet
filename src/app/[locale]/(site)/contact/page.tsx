import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/site/motion/Reveal";
import { Container } from "@/components/ui";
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
    { icon: Phone, label: t("Pages.contactPhone"), value: "+670 7700 0000", href: "tel:+67077000000" },
    { icon: Mail, label: t("Pages.contactEmail"), value: "hello@timorfleet.example", href: "mailto:hello@timorfleet.example" },
    { icon: MapPin, label: t("Pages.contactAddress"), value: t("Footer.address") },
    { icon: Clock, label: t("Pages.contactHours"), value: t("Pages.contactHoursValue") },
  ];
  return (
    <Container className="max-w-3xl py-14 md:py-20">
      <Reveal>
        <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-gold-700">
          <span aria-hidden className="h-px w-10 bg-gold-500" />
          Timor Fleet
        </p>
        <h1 className="display mt-6 text-5xl text-navy-900 md:text-6xl">{t("Pages.contactTitle")}</h1>
        <p className="mt-5 text-lg leading-relaxed text-slate-700">{t("Pages.contactLead")}</p>
      </Reveal>
      <ul className="mt-10 grid gap-4 sm:grid-cols-2">
        {rows.map(({ icon: Icon, label, value, href }, i) => (
          <Reveal as="li" key={label} delay={i} className="flex items-start gap-4 rounded-3xl border border-navy-900/10 bg-white p-6">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full border border-gold-500/50 bg-gold-500/10 text-gold-700">
              <Icon className="size-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{label}</p>
              {href ? (
                <a href={href} className="mt-1 block break-words font-semibold text-navy-900 underline decoration-gold-500/60 underline-offset-4 hover:decoration-navy-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900">
                  {value}
                </a>
              ) : (
                <p className="mt-1 font-semibold text-navy-900">{value}</p>
              )}
            </div>
          </Reveal>
        ))}
      </ul>
    </Container>
  );
}
