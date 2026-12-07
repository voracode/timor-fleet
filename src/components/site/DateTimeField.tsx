"use client";

import { Calendar, Clock } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/components/ui";

/**
 * Date + time field in the Timor-Leste convention: day/month/year and a 24-hour clock, whatever language the visitor's
 * browser or OS uses (a native <input type="datetime-local"> follows the OS locale and cannot be forced).
 *
 * The value it reports — and posts through the hidden input when `name` is set — is always the standard wall-clock
 * string "YYYY-MM-DDTHH:mm" that the server and parseDiliLocal() expect.
 *
 * Date: type digits (slashes are inserted: "10122026" → "10/12/2026"), or use the calendar button.
 * Time: one button ("09:00") opening a compact panel — a 6×4 grid of hours, then quarter-hour minutes.
 */

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const QUARTERS = ["00", "15", "30", "45"];

/** "2026-12-10" → "10/12/2026" */
const toDisplay = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");

/** "10/12/2026" → "2026-12-10", or null when it is not a real calendar date. */
function fromDisplay(text: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!m) return null;
  const [, dd, mm, yyyy] = m as unknown as [string, string, string, string];
  const d = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd)));
  const real = d.getUTCFullYear() === Number(yyyy) && d.getUTCMonth() === Number(mm) - 1 && d.getUTCDate() === Number(dd);
  return real && Number(yyyy) >= 2000 ? `${yyyy}-${mm}-${dd}` : null;
}

function mask(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 8);
  if (d.length > 4) return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
  if (d.length > 2) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return d;
}

export function DateTimeField({
  id,
  name,
  value,
  defaultValue,
  onChange,
  min,
  required,
  className,
}: {
  id: string;
  /** Adds a hidden input with this name so the field works in a plain <form>. */
  name?: string;
  /** Controlled value "YYYY-MM-DDTHH:mm". Omit to let the field keep its own state. */
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Earliest selectable "YYYY-MM-DDTHH:mm"; only its date part is enforced by the calendar picker. */
  min?: string;
  required?: boolean;
  className?: string;
}) {
  const t = useTranslations("Search");
  const initial = value ?? defaultValue ?? "";
  const [text, setText] = useState(toDisplay(initial.slice(0, 10)));
  const [hh, setHh] = useState(initial.slice(11, 13) || "09");
  const [mm, setMm] = useState(initial.slice(14, 16) || "00");
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const iso = fromDisplay(text);
  const composed = iso ? `${iso}T${hh}:${mm}` : "";
  const invalid = text.length === 10 && !iso;

  // Follow the parent when it changes the value from outside (e.g. a reset); never fight what the user is typing.
  useEffect(() => {
    if (value === undefined || value === composed) return;
    setText(toDisplay(value.slice(0, 10)));
    if (value.length >= 16) {
      setHh(value.slice(11, 13));
      setMm(value.slice(14, 16));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  // Close the time panel on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const report = (nextIso: string | null, nextHh: string, nextMm: string) => onChange?.(nextIso ? `${nextIso}T${nextHh}:${nextMm}` : "");

  // A minute that is not on the quarter-hour (e.g. a link with 09:07) stays selectable.
  const minutes = QUARTERS.includes(mm) ? QUARTERS : [...QUARTERS, mm].sort();
  const choice = "flex h-10 items-center justify-center rounded-lg text-sm font-medium tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-navy-900";

  return (
    <div
      ref={box}
      className={cn(
        "relative flex h-12 items-center gap-1 rounded-xl border bg-white px-3 shadow-sm focus-within:border-navy-900 focus-within:ring-2 focus-within:ring-navy-900/15",
        invalid ? "border-crimson-600" : "border-line",
        className,
      )}
    >
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        required={required}
        pattern="\d{2}/\d{2}/\d{4}"
        placeholder={t("datePlaceholder")}
        aria-invalid={invalid || undefined}
        value={text}
        onChange={(e) => {
          const next = mask(e.target.value);
          setText(next);
          report(fromDisplay(next), hh, mm);
        }}
        className="w-0 min-w-0 flex-1 bg-transparent py-1 text-sm text-ink placeholder:text-slate-400 focus:outline-none"
      />

      <span className="relative shrink-0">
        <button
          type="button"
          aria-label={t("pickDate")}
          onClick={() => {
            const el = picker.current;
            if (!el) return;
            try {
              el.showPicker();
            } catch {
              el.focus();
            }
          }}
          className="flex size-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-navy-900 focus-visible:outline-2 focus-visible:outline-navy-900"
        >
          <Calendar className="size-4" aria-hidden />
        </button>
        {/* Native calendar popup only; its own text is never shown. */}
        <input
          ref={picker}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          min={min?.slice(0, 10)}
          value={iso ?? ""}
          onChange={(e) => {
            if (!e.target.value) return;
            setText(toDisplay(e.target.value));
            report(e.target.value, hh, mm);
          }}
          className="pointer-events-none absolute inset-0 size-8 opacity-0"
        />
      </span>

      <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-line" />

      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`${t("time")}: ${hh}:${mm}`}
        onClick={() => setOpen((v) => !v)}
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-medium tabular-nums text-ink hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-navy-900"
      >
        <Clock className="size-4 text-slate-500" aria-hidden />
        {hh}:{mm}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={t("time")}
          className="absolute right-0 top-full z-50 mt-2 w-[19.5rem] max-w-[calc(100vw-2rem)] rounded-2xl border border-navy-900/10 bg-white p-4 shadow-2xl shadow-navy-900/20"
        >
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t("hour")}</p>
          <div className="grid grid-cols-6 gap-1">
            {HOURS.map((h) => (
              <button
                key={h}
                type="button"
                aria-pressed={h === hh}
                onClick={() => {
                  setHh(h);
                  report(iso, h, mm);
                }}
                className={cn(choice, h === hh ? "bg-navy-900 text-white" : "text-ink hover:bg-slate-100")}
              >
                {h}
              </button>
            ))}
          </div>

          <p className="mb-2 mt-4 text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t("minute")}</p>
          <div className="grid grid-cols-4 gap-1">
            {minutes.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={m === mm}
                onClick={() => {
                  setMm(m);
                  report(iso, hh, m);
                  setOpen(false);
                  trigger.current?.focus();
                }}
                className={cn(choice, m === mm ? "bg-navy-900 text-white" : "text-ink hover:bg-slate-100")}
              >
                :{m}
              </button>
            ))}
          </div>
        </div>
      )}

      {name && <input type="hidden" name={name} value={composed} />}
    </div>
  );
}
