import { getTranslations } from "next-intl/server";
import { BackToTop } from "./BackToTop";
import { MotionProvider } from "./motion/MotionProvider";
import { SiteFooter } from "./SiteFooter";
import { SiteHeader } from "./SiteHeader";

/** Public-site chrome (header, footer, motion, back-to-top). Used by the (site) layout and by the not-found page. */
export async function SiteFrame({ children }: { children: React.ReactNode }) {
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
