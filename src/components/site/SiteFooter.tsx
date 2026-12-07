import { Mail, MapPin, Phone } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Container } from "@/components/ui";

export async function SiteFooter() {
  const t = await getTranslations();
  const year = new Date().getFullYear();
  return (
    <footer className="mt-24 bg-navy-900 text-slate-300 print:hidden">
      <Container className="grid gap-8 py-12 md:grid-cols-3">
        <div>
          <p className="font-display text-2xl font-extrabold tracking-wide text-white">
            TIMOR <span className="text-gold-500">FLEET</span>
          </p>
          <p className="mt-2 max-w-xs text-sm text-slate-400">{t("Brand.tagline")}</p>
        </div>
        <nav className="flex flex-col gap-2 text-sm" aria-label="Footer">
          <Link href="/vehicles" className="hover:text-white">{t("Nav.vehicles")}</Link>
          <Link href="/about" className="hover:text-white">{t("Nav.aboutUs")}</Link>
          <Link href="/deals" className="hover:text-white">{t("Nav.deals")}</Link>
          <Link href="/contact" className="hover:text-white">{t("Nav.contact")}</Link>
        </nav>
        <ul className="space-y-2 text-sm">
          <li className="flex items-center gap-2"><MapPin className="size-4 text-gold-500" aria-hidden />{t("Footer.address")}</li>
          <li className="flex items-center gap-2"><Phone className="size-4 text-gold-500" aria-hidden />+670 7700 0000</li>
          <li className="flex items-center gap-2"><Mail className="size-4 text-gold-500" aria-hidden />hello@timorfleet.example</li>
        </ul>
      </Container>
      <div className="border-t border-white/10">
        <Container className="flex flex-col gap-1 pb-24 pt-5 text-xs text-slate-400 sm:flex-row sm:justify-between md:pb-5">
          <p>{t("Footer.rights", { year })}</p>
          <p>{t("Footer.photoCredits")}</p>
        </Container>
      </div>
    </footer>
  );
}
