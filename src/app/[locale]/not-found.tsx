import { ArrowRight, Car } from "lucide-react";
import { useTranslations } from "next-intl";
import { Reveal } from "@/components/site/motion/Reveal";
import { Ridges } from "@/components/site/motion/Ridges";
import { Tais } from "@/components/site/motion/Tais";
import { SiteFrame } from "@/components/site/SiteFrame";
import { ButtonLink, Container } from "@/components/ui";

export default function NotFound() {
  const t = useTranslations("NotFound");
  const tn = useTranslations("Nav");
  return (
    <SiteFrame>
      <section className="relative isolate overflow-clip bg-gradient-to-b from-gold-500/[0.12] via-ivory to-ivory">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 mx-auto max-w-3xl text-navy-900/[0.07]">
          <Tais gold={0.25} />
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[60%] text-navy-900/[0.07]">
          <Ridges layer={2} className="size-full" />
        </div>
        <Container className="flex min-h-[60vh] flex-col items-center justify-center py-20 text-center md:py-28">
          <Reveal className="flex flex-col items-center">
            <p className="display text-8xl leading-none text-gold-700/40 md:text-9xl" aria-hidden>
              404
            </p>
            <h1 className="display mt-6 text-balance text-4xl text-navy-900 md:text-5xl">{t("title")}</h1>
            <p className="mt-4 max-w-md text-pretty text-muted md:text-lg">{t("description")}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <ButtonLink href="/" size="lg">
                {t("backHome")}
                <ArrowRight className="size-4" aria-hidden />
              </ButtonLink>
              <ButtonLink href="/vehicles" variant="outline" size="lg">
                <Car className="size-4" aria-hidden />
                {tn("vehicles")}
              </ButtonLink>
            </div>
          </Reveal>
        </Container>
      </section>
    </SiteFrame>
  );
}
