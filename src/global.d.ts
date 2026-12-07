import type { routing } from "@/i18n/routing";
import type en from "../messages/en.json";

// Type-safe `t("namespace.key")` and `useLocale()` across the app.
declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof en;
  }
}
