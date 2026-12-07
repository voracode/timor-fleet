"use client";

import { useTranslations } from "next-intl";
import { ApiClientError } from "./api-client";
import { isKnownErrorCode } from "./errors";

/** Turn anything thrown by `api()` into a translated, user-friendly message. */
export function useApiError() {
  const t = useTranslations("Errors");
  return (err: unknown): string => {
    const code = err instanceof ApiClientError ? err.code : "";
    return isKnownErrorCode(code) ? t(`codes.${code}`) : t("generic");
  };
}
