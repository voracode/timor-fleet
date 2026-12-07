import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { DILI_TZ } from "@/lib/datetime/dili";
import { routing, type Locale } from "./routing";
import en from "../../messages/en.json";

type Messages = typeof en;

const loaders: Record<Exclude<Locale, "en">, () => Promise<{ default: unknown }>> = {
  tet: () => import("../../messages/tet.json"),
  pt: () => import("../../messages/pt.json"),
  id: () => import("../../messages/id.json"),
};

/** Overlay `source` on `base`; any key missing/empty in `source` falls back to `base` (English). */
function withFallback<T>(base: T, source: unknown): T {
  if (Array.isArray(base) || typeof base !== "object" || base === null) {
    return typeof source === typeof base && source !== "" && source != null ? (source as T) : base;
  }
  const src = typeof source === "object" && source !== null ? (source as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(base)) {
    out[key] = withFallback((base as Record<string, unknown>)[key], src[key]);
  }
  return out as T;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;

  const messages: Messages =
    locale === "en" ? en : withFallback(en, (await loaders[locale]()).default);

  return {
    locale,
    messages,
    // Every date rendered through next-intl's formatter is shown in Dili time.
    timeZone: DILI_TZ,
    formats: {
      number: { usd: { style: "currency", currency: "USD" } },
      dateTime: {
        short: { day: "numeric", month: "short", year: "numeric" },
        dateTime: { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
        time: { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
      },
    },
  };
});
