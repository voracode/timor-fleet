import { getTranslations } from "next-intl/server";
import { BackToTop } from "@/components/site/BackToTop";
import { MotionProvider } from "@/components/site/motion/MotionProvider";
import { SiteFooter } from "@/components/site/SiteFooter";
import { SiteHeader } from "@/components/site/SiteHeader";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("Common");
  const tNav = await getTranslations("Nav");
  return (
    <div className="site-theme min-h-screen">
      <MotionProvider />
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-navy-900 px-4 py-2 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        {tNav("skipToContent")}
      </a>
      <SiteHeader />
      <main id="main">{children}</main>
      <SiteFooter />
      <BackToTop label={t("backToTop")} />
    </div>
  );
}
