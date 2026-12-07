/**
 * Locale-aware display formatting, always in Asia/Dili.
 *
 * Why not just Intl? ICU has no data for Tetun (`tet`) — `Intl.DateTimeFormat("tet")` silently
 * returns English. So en/pt/id go through Intl, and Tetun is assembled from Dili wall-clock parts
 * with Tetun month / weekday names. 24-hour clock everywhere (invoices, handover forms, timeline).
 */
import type { Locale } from "@/i18n/routing";
import { DILI_TZ, diliParts } from "./dili";

export type DateStyle = "date" | "dateTime" | "time" | "long" | "longDateTime";

const INTL_LOCALE: Record<Exclude<Locale, "tet">, string> = {
  en: "en-US",
  pt: "pt-PT",
  id: "id-ID",
};

const TET_MONTHS_SHORT = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Agu", "Set", "Out", "Nov", "Dez"];
const TET_MONTHS_LONG = [
  "Janeiru", "Fevereiru", "Marsu", "Abríl", "Maiu", "Juñu",
  "Jullu", "Agostu", "Setembru", "Outubru", "Novembru", "Dezembru",
];
const TET_WEEKDAYS_LONG = ["Domingu", "Segunda", "Tersa", "Kuarta", "Kinta", "Sexta", "Sábadu"];

const INTL_OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  date: { day: "numeric", month: "short", year: "numeric" },
  time: { hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  dateTime: { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
  long: { weekday: "long", day: "numeric", month: "long", year: "numeric" },
  longDateTime: { weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
};

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * Format an instant for display in the given UI language, in Dili time.
 *
 *   formatDateTime(d, "en", "dateTime") → "Dec 10, 2026, 09:00"
 *   formatDateTime(d, "tet", "long")    → "Kinta, 10 Dezembru 2026"
 */
export function formatDateTime(date: Date | string | number, locale: Locale, style: DateStyle = "dateTime"): string {
  const instant = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(instant.getTime())) throw new RangeError("Invalid date");

  if (locale !== "tet") {
    return new Intl.DateTimeFormat(INTL_LOCALE[locale], { ...INTL_OPTIONS[style], timeZone: DILI_TZ }).format(instant);
  }

  const p = diliParts(instant);
  const time = `${pad2(p.hour)}:${pad2(p.minute)}`;
  const month = (style === "long" || style === "longDateTime" ? TET_MONTHS_LONG : TET_MONTHS_SHORT)[p.month - 1];
  const day = `${p.day} ${month} ${p.year}`;

  switch (style) {
    case "time":
      return time;
    case "date":
      return day;
    case "dateTime":
      return `${day}, ${time}`;
    case "long":
      return `${TET_WEEKDAYS_LONG[p.weekday]}, ${day}`;
    case "longDateTime":
      return `${TET_WEEKDAYS_LONG[p.weekday]}, ${day}, ${time}`;
  }
}
