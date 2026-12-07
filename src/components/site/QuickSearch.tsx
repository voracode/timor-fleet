"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { useRouter } from "@/i18n/navigation";
import { Button, Card, Field, Select, cn } from "@/components/ui";
import { DateTimeField } from "./DateTimeField";
import { parseDiliLocal } from "@/lib/datetime/dili";

/**
 * The floating "Quick Search" bar: start, end, service type → /vehicles. Times are Asia/Dili wall-clock.
 * `min` is computed on the server (Dili now + lead time) so the form is correct before hydration.
 */
export function QuickSearch({
  defaults,
  minStart,
  leadMinutes = 30,
  category,
  className,
  floating = false,
}: {
  defaults: { start: string; end: string; serviceType: "SELF_DRIVE" | "WITH_DRIVER" };
  minStart: string;
  leadMinutes?: number;
  category?: string;
  className?: string;
  floating?: boolean;
}) {
  const t = useTranslations("Search");
  const te = useTranslations("Enums.serviceType");
  const router = useRouter();
  const id = useId();
  const [start, setStart] = useState(defaults.start);
  const [end, setEnd] = useState(defaults.end);
  const [serviceType, setServiceType] = useState(defaults.serviceType);
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      const s = parseDiliLocal(start);
      const en = parseDiliLocal(end);
      if (!(en > s)) return setError(t("invalidRange"));
      if (s.getTime() < Date.now() + leadMinutes * 60_000 - 60_000) return setError(t("pickupTooSoon", { minutes: leadMinutes }));
    } catch {
      return setError(t("invalidRange"));
    }
    setError(null);
    router.push({ pathname: "/vehicles", query: { start, end, serviceType, ...(category ? { category } : {}) } });
  }

  return (
    <Card className={cn("p-4 sm:p-6", floating && "border-white/70! bg-white/80! shadow-2xl shadow-navy-900/10 backdrop-blur-xl", className)}>
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-2 xl:grid-cols-[1.3fr_1.3fr_1fr_auto] xl:items-end">
        <Field label={t("startDateTime")} htmlFor={`${id}-start`}>
          <DateTimeField id={`${id}-start`} required min={minStart} value={start} onChange={setStart} />
        </Field>
        <Field label={t("endDateTime")} htmlFor={`${id}-end`}>
          <DateTimeField id={`${id}-end`} required min={start || minStart} value={end} onChange={setEnd} />
        </Field>
        <Field label={t("serviceType")} htmlFor={`${id}-svc`}>
          <Select id={`${id}-svc`} className="h-12" value={serviceType} onChange={(e) => setServiceType(e.target.value as typeof serviceType)}>
            <option value="SELF_DRIVE">{te("SELF_DRIVE")}</option>
            <option value="WITH_DRIVER">{te("WITH_DRIVER")}</option>
          </Select>
        </Field>
        <Button type="submit" variant="dark" size="lg" className="w-full md:w-auto">
          <Search className="size-4" aria-hidden />
          {t("searchCars")}
        </Button>
      </form>
      <p className="mt-3 text-xs text-muted">{t("timezoneNote")}</p>
      {error && (
        <p role="alert" className="mt-2 text-sm font-medium text-crimson-700">
          {error}
        </p>
      )}
    </Card>
  );
}
