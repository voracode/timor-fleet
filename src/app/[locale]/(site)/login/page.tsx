import { CalendarCheck, Coins, Headset, Wrench } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Reveal } from "@/components/site/motion/Reveal";
import { Ridges } from "@/components/site/motion/Ridges";
import { Tais } from "@/components/site/motion/Tais";
import { LoginPanel } from "@/components/site/LoginPanel";
import { Container } from "@/components/ui";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { safeNext } from "@/lib/safe-next";
import { getCurrentUser } from "@/server/auth/current-user";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const locale = toLocale((await params).locale);
  const t = await getTranslations({ locale, namespace: "Nav" });
  return { title: t("signIn") };
}

export default async function LoginPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  const { next } = await searchParams;

  const user = await getCurrentUser();
  const fallback = user?.role === "ADMIN" || user?.role === "OWNER" ? "/admin" : user?.role === "DRIVER" ? "/driver" : "/account";
  const target = safeNext(next, fallback);
  if (user) redirect({ href: target, locale });

  const t = await getTranslations();
  const points = [
    { icon: Wrench, label: t("Trust.wellMaintained") },
    { icon: Coins, label: t("Trust.affordableRates") },
    { icon: CalendarCheck, label: t("Trust.easyBooking") },
    { icon: Headset, label: t("Trust.support") },
  ];

  return (
    <section className="relative isolate overflow-clip bg-gradient-to-b from-gold-500/[0.12] via-ivory to-ivory">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[60%] text-navy-900/[0.07]">
        <Ridges layer={2} className="size-full" />
      </div>
      <Container className="py-12 md:py-20">
        <h1 className="sr-only">{t("Nav.signIn")}</h1>
        <Reveal className="mx-auto grid max-w-4xl overflow-clip rounded-3xl border border-navy-900/10 bg-white shadow-[0_30px_80px_-40px_rgba(15,23,42,0.35)] md:grid-cols-[0.9fr_1fr]">
          <div className="relative isolate hidden overflow-clip bg-navy-900 p-10 text-white md:block">
            <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 text-white/[0.05]">
              <div className="absolute left-1/2 top-1/2 w-[700px] max-w-none -translate-x-1/2 -translate-y-1/2">
                <Tais gold={0.1} />
              </div>
              <div className="absolute -right-16 -top-16 size-64 rounded-full bg-gold-500/15 blur-3xl" />
            </div>
            <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-gold-500">
              <span aria-hidden className="h-px w-10 bg-gold-500" />
              Timor Fleet
            </p>
            <p className="display mt-6 text-balance text-3xl leading-tight text-white">{t("Home.whyTitle")}</p>
            <p className="mt-3 text-slate-300">{t("Brand.tagline")}</p>
            <ul className="mt-10 grid gap-5">
              {points.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-4">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full border border-gold-500/50 bg-gold-500/10 text-gold-500">
                    <Icon className="size-5" strokeWidth={1.6} aria-hidden />
                  </span>
                  <span className="text-sm font-medium text-white">{label}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col justify-center p-6 sm:p-10">
            <LoginPanel next={safeNext(next, "/account")} />
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
