import { Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/site/motion/Reveal";
import { Tais } from "@/components/site/motion/Tais";
import { ContactForm } from "@/components/site/ContactForm";
import { PageHero } from "@/components/site/PageHero";
import { Container } from "@/components/ui";
import { toLocale } from "@/i18n/routing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Pages" });
  return { title: t("contactTitle") };
}

const PHONE = "+670 7700 0000";
const PHONE_DIGITS = "67077000000";
const EMAIL = "hello@timorfleet.example";

export default async function ContactPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations();
  const rows = [
    { icon: Phone, label: t("Pages.contactPhone"), value: PHONE, href: `tel:+${PHONE_DIGITS}` },
    { icon: Mail, label: t("Pages.contactEmail"), value: EMAIL, href: `mailto:${EMAIL}` },
    { icon: MapPin, label: t("Pages.contactAddress"), value: t("Footer.address") },
    { icon: Clock, label: t("Pages.contactHours"), value: t("Pages.contactHoursValue") },
  ];

  return (
    <>
      <PageHero eyebrow="Timor Fleet" title={t("Pages.contactTitle")} lead={t("Pages.contactLead")} overlap />

      <Container className="relative -mt-20 pb-24 md:-mt-24">
        <Reveal className="grid overflow-clip rounded-3xl border border-navy-900/10 bg-white shadow-[0_30px_80px_-40px_rgba(15,23,42,0.35)] lg:grid-cols-[0.8fr_1.2fr]">
          {/* Details panel */}
          <div className="relative isolate overflow-clip bg-navy-900 p-8 text-white sm:p-10">
            <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 text-white/[0.05]">
              <div className="absolute left-1/2 top-1/2 w-[760px] max-w-none -translate-x-1/2 -translate-y-1/2">
                <Tais gold={0.1} />
              </div>
              <div className="absolute -right-16 -top-16 size-64 rounded-full bg-gold-500/15 blur-3xl" />
            </div>
            <ul className="grid gap-7">
              {rows.map(({ icon: Icon, label, value, href }) => (
                <li key={label} className="flex items-start gap-4">
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-full border border-gold-500/50 bg-gold-500/10 text-gold-500">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-[0.16em] text-gold-500">{label}</p>
                    {href ? (
                      <a href={href} className="mt-1 block break-words font-medium text-white underline decoration-gold-500/60 underline-offset-4 hover:decoration-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                        {value}
                      </a>
                    ) : (
                      <p className="mt-1 font-medium text-white">{value}</p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <a
              href={`https://wa.me/${PHONE_DIGITS}`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-10 inline-flex h-11 items-center justify-center gap-2 rounded-full border border-white/30 px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <MessageCircle className="size-4" aria-hidden />
              {t("ContactForm.whatsapp")}
            </a>
          </div>

          {/* Message form */}
          <div className="relative p-8 sm:p-10">
            <ContactForm />
          </div>
        </Reveal>
      </Container>
    </>
  );
}
