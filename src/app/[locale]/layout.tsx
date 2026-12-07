import type { Metadata } from "next";
import { Fraunces, Inter, Montserrat } from "next/font/google";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import "../globals.css";

const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", display: "swap" });
const montserrat = Montserrat({ subsets: ["latin", "latin-ext"], variable: "--font-montserrat", weight: ["600", "700", "800"], display: "swap" });
// Serif for the public site's headings (luxury editorial feel). Variable font: any weight 100–900.
const fraunces = Fraunces({ subsets: ["latin", "latin-ext"], variable: "--font-fraunces", display: "swap" });

const MOTION_FLAG = `if(!matchMedia("(prefers-reduced-motion: reduce)").matches)document.documentElement.classList.add("motion")`;

type Props = {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
};

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return {};
  const t = await getTranslations({ locale, namespace: "Metadata" });
  return { title: { default: t("title"), template: "%s · Timor Fleet" }, description: t("description"), icons: { icon: "/brand/logo-mark.png" } };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();

  // Enables static rendering for this locale where the page allows it.
  setRequestLocale(locale);

  return (
    // suppressHydrationWarning: a tiny inline script in the public layout adds `motion` to <html> before first paint.
    <html lang={locale} className={`${inter.variable} ${montserrat.variable} ${fraunces.variable}`} suppressHydrationWarning>
      <head>
        {/* Runs before first paint so scroll-reveal content never flashes visible-then-hidden. Skipped for reduced motion. */}
        <script dangerouslySetInnerHTML={{ __html: MOTION_FLAG }} />
      </head>
      <body className="min-h-screen bg-white text-ink antialiased">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
      </body>
    </html>
  );
}
