/**
 * Dynamic (database) content that is translated: vehicles.description_i18n / terms_i18n,
 * notification_templates.subject_i18n / body_i18n.
 *
 * Shape: {"en": "...", "tet": "...", "pt": "...", "id": "..."} — "en" is mandatory (DB CHECK),
 * every other language is optional and falls back to English.
 */
import { defaultLocale, locales, type Locale } from "@/i18n/routing";

export type I18nText = { en: string } & Partial<Record<Exclude<Locale, "en">, string>>;

/** Pick the text for `locale`, falling back to English, then to "". Accepts raw Prisma JSON. */
export function localized(value: unknown, locale: Locale): string {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return "";
  const map = value as Record<string, unknown>;
  for (const key of [locale, defaultLocale]) {
    const text = map[key];
    if (typeof text === "string" && text.trim() !== "") return text;
  }
  return "";
}

/** Build an I18nText from partial input, dropping blanks. Throws if the English text is missing. */
export function buildI18n(input: Partial<Record<Locale, string>>): I18nText {
  const out: Partial<Record<Locale, string>> = {};
  for (const l of locales) {
    const text = input[l]?.trim();
    if (text) out[l] = text;
  }
  if (!out.en) throw new Error('i18n text requires an English ("en") value');
  return out as I18nText;
}

/**
 * Fill `{{placeholders}}` in a notification template. Unknown placeholders are left visible
 * (so a missing variable is noticed in testing instead of silently becoming blank).
 */
export function renderTemplate(
  template: unknown,
  locale: Locale,
  vars: Record<string, string | number>,
): string {
  return localized(template, locale).replace(/\{\{\s*(\w+)\s*\}\}/g, (whole, name: string) =>
    name in vars ? String(vars[name]) : whole,
  );
}
