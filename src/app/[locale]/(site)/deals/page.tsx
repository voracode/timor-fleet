import { Tag } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ButtonLink, Container } from "@/components/ui";
import { toLocale } from "@/i18n/routing";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Pages" });
  return { title: t("dealsTitle") };
}

export default async function DealsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const t = await getTranslations("Pages");
  return (
    <Container className="max-w-3xl py-14 text-center">
      <span className="mx-auto flex size-14 items-center justify-center rounded-full bg-gold-500/20 text-amber-800">
        <Tag className="size-7" aria-hidden />
      </span>
      <h1 className="mt-5 font-display text-4xl font-extrabold text-navy-900">{t("dealsTitle")}</h1>
      <p className="mx-auto mt-3 max-w-xl text-lg text-slate-700">{t("dealsEmpty")}</p>
      <ButtonLink href="/vehicles" size="lg" className="mt-8">
        {t("dealsCta")}
      </ButtonLink>
    </Container>
  );
}
