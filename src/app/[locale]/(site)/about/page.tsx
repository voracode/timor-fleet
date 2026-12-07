import { getTranslations, setRequestLocale } from "next-intl/server";
import { ButtonLink, Container } from "@/components/ui";
import { toLocale } from "@/i18n/routing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Pages" });
  return { title: t("aboutTitle") };
}

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations("Pages");
  return (
    <Container className="max-w-3xl py-14">
      <h1 className="font-display text-4xl font-extrabold text-navy-900">{t("aboutTitle")}</h1>
      <p className="mt-3 text-xl font-semibold text-crimson-700">{t("aboutLead")}</p>
      <div className="mt-8 space-y-4 text-lg leading-relaxed text-slate-700">
        <p>{t("aboutBody1")}</p>
        <p>{t("aboutBody2")}</p>
        <p>{t("aboutBody3")}</p>
      </div>
      <ButtonLink href="/vehicles" size="lg" className="mt-8">
        {t("dealsCta")}
      </ButtonLink>
    </Container>
  );
}
