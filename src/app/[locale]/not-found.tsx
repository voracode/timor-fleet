import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

export default function NotFound() {
  const t = useTranslations("NotFound");
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col items-start justify-center gap-4 px-6">
      <h1 className="font-display text-3xl font-extrabold text-navy-900">{t("title")}</h1>
      <p className="text-muted">{t("description")}</p>
      <Link href="/" className="rounded-full bg-crimson-600 px-5 py-2.5 font-semibold text-white hover:bg-crimson-700">
        {t("backHome")}
      </Link>
    </main>
  );
}
