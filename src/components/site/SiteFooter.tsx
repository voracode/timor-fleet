import { Mail, MapPin, Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Container } from "@/components/ui";

/** Payment methods shown as neutral wordmark chips (brand names are not translated). */
const PAYMENTS = ["VISA", "MASTERCARD", "UNIONPAY", "MOSAN", "TUQR"] as const;

const SOCIALS = [
  {
    name: "Facebook",
    icon: (
      <svg viewBox="0 0 24 24" fill="currentColor" className="size-[18px]" aria-hidden>
        <path d="M13.5 21v-8h2.7l.5-3.3h-3.2V7.6c0-1 .4-1.6 1.7-1.6H17V3.2C16.6 3.1 15.7 3 14.7 3 12.3 3 10.6 4.5 10.6 7.2v2.5H8V13h2.6v8h2.9z" />
      </svg>
    ),
  },
  {
    name: "Instagram",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="size-[18px]" aria-hidden>
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.4" cy="6.6" r="1" fill="currentColor" stroke="none" />
      </svg>
    ),
  },
  {
    name: "TikTok",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-[18px]" aria-hidden>
        <path d="M14 3v11.2a3.6 3.6 0 1 1-3.6-3.6" />
        <path d="M14 3c.3 2.3 1.9 4 4.6 4.2" />
      </svg>
    ),
  },
] as const;

const heading = "text-xs font-semibold uppercase tracking-[0.2em] text-gold-500";

export async function SiteFooter() {
  const t = await getTranslations();
  const year = new Date().getFullYear();
  return (
    <footer className="mt-24 bg-navy-900 text-slate-300 print:hidden">
      {/* Hairline that lets the closing call-to-action flow into the footer. */}
      <div aria-hidden className="h-px bg-gradient-to-r from-transparent via-gold-500/50 to-transparent" />

      <Container className="grid gap-12 py-16 sm:grid-cols-2 lg:grid-cols-[1.3fr_0.8fr_1.2fr_1.3fr] lg:gap-10">
        <div>
          <p className="font-display text-3xl tracking-wide text-white">
            TIMOR <span className="text-gold-500">FLEET</span>
          </p>
          <p className="mt-3 max-w-xs leading-relaxed text-slate-400">{t("Brand.tagline")}</p>

          {/* Social profiles: icons only for now — links will be added once the accounts exist. */}
          <p className={`${heading} mt-8`}>{t("Footer.follow")}</p>
          <ul className="mt-4 flex gap-3">
            {SOCIALS.map(({ name, icon }) => (
              <li key={name}>
                <span role="img" aria-label={name} title={name} className="flex size-10 items-center justify-center rounded-full border border-white/15 text-slate-200">
                  {icon}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <nav aria-label="Footer">
          <p className={heading}>{t("Footer.explore")}</p>
          <ul className="mt-5 space-y-3">
            {(
              [
                ["/vehicles", "Nav.vehicles"],
                ["/deals", "Nav.deals"],
                ["/about", "Nav.aboutUs"],
                ["/contact", "Nav.contact"],
              ] as const
            ).map(([href, key]) => (
              <li key={href}>
                <Link href={href} className="inline-block text-slate-300 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                  {t(key)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <p className={heading}>{t("Footer.contactTitle")}</p>
          <ul className="mt-5 space-y-4">
            <li className="flex items-start gap-3">
              <MapPin className="mt-0.5 size-4 shrink-0 text-gold-500" aria-hidden />
              {t("Footer.address")}
            </li>
            <li className="flex items-start gap-3">
              <Phone className="mt-0.5 size-4 shrink-0 text-gold-500" aria-hidden />
              +670 7700 0000
            </li>
            <li className="flex items-start gap-3">
              <Mail className="mt-0.5 size-4 shrink-0 text-gold-500" aria-hidden />
              hello@timorfleet.example
            </li>
          </ul>
        </div>

        <div>
          <p className={heading}>{t("Footer.payTitle")}</p>
          <ul className="mt-5 flex flex-wrap gap-2">
            {PAYMENTS.map((name) => (
              <li key={name} className="inline-flex h-9 items-center rounded-lg bg-white px-3.5 text-[11px] font-extrabold tracking-[0.14em] text-navy-900">
                {name}
              </li>
            ))}
          </ul>
        </div>
      </Container>

      <div className="border-t border-white/10">
        <Container className="flex flex-col gap-2 pb-24 pt-6 text-xs text-slate-400 sm:flex-row sm:justify-between sm:pr-24 md:pb-6">
          <p>{t("Footer.rights", { year })}</p>
          <p className="max-w-xl sm:text-right">{t("Footer.photoCredits")}</p>
        </Container>
      </div>
    </footer>
  );
}
