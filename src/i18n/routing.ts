import { defineRouting } from "next-intl/routing";

/** Supported UI languages. English is the default and lives at `/` (no prefix). */
export const locales = ["en", "tet", "pt", "id"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";

export const routing = defineRouting({
  locales,
  defaultLocale,
  // en → /, tet → /tet, pt → /pt, id → /id
  localePrefix: "as-needed",
  // Always serve English at "/" unless the visitor picks a language with the switcher.
  // (Browsers almost never advertise Tetun, so Accept-Language sniffing would be misleading.)
  localeDetection: false,
});

/** Short labels for the navbar switcher: EN | TET | PT | ID */
export const localeLabels: Record<Locale, string> = {
  en: "EN",
  tet: "TET",
  pt: "PT",
  id: "ID",
};

/** Native language names (used as title / aria-label of the switcher). */
export const localeNames: Record<Locale, string> = {
  en: "English",
  tet: "Tetun",
  pt: "Português",
  id: "Bahasa Indonesia",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (locales as readonly string[]).includes(value);
}

/** Narrow a route param to a Locale (the locale layout already 404s unknown ones, so falling back is safe). */
export function toLocale(value: string): Locale {
  return isLocale(value) ? value : defaultLocale;
}
