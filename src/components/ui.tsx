/** Small, dependency-free UI kit in the Timor Fleet brand (navy / crimson / gold). */
import { Loader2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { ComponentProps, ReactNode } from "react";

export const cn = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" ");

// ───────────────────────── buttons ─────────────────────────

const VARIANTS = {
  primary: "bg-crimson-600 text-white hover:bg-crimson-700 focus-visible:outline-crimson-600",
  dark: "bg-navy-900 text-white hover:bg-navy-800 focus-visible:outline-navy-900",
  outline: "border border-line bg-white text-navy-900 hover:bg-surface focus-visible:outline-navy-900",
  ghost: "text-navy-900 hover:bg-slate-100 focus-visible:outline-navy-900",
  danger: "bg-white text-crimson-700 border border-crimson-600/40 hover:bg-crimson-600/5 focus-visible:outline-crimson-600",
} as const;
const SIZES = { sm: "h-9 px-3.5 text-sm", md: "h-11 px-5 text-sm", lg: "h-12 px-7 text-base" } as const;

type ButtonStyle = { variant?: keyof typeof VARIANTS; size?: keyof typeof SIZES; className?: string };
const buttonClass = ({ variant = "primary", size = "md", className }: ButtonStyle) =>
  cn(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full font-semibold transition-colors",
    "focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
    VARIANTS[variant],
    SIZES[size],
    className,
  );

export function Button({
  variant,
  size,
  className,
  loading,
  children,
  disabled,
  ...rest
}: ButtonStyle & ComponentProps<"button"> & { loading?: boolean }) {
  return (
    <button {...rest} disabled={disabled || loading} className={buttonClass({ variant, size, className })}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({ variant, size, className, ...rest }: ButtonStyle & ComponentProps<typeof Link>) {
  return <Link {...rest} className={buttonClass({ variant, size, className })} />;
}

// ───────────────────────── layout ─────────────────────────

export function Container({ className, ...rest }: ComponentProps<"div">) {
  return <div {...rest} className={cn("mx-auto w-full max-w-6xl px-4 sm:px-6", className)} />;
}

/** `soft` is the public-site look: larger radius, hairline border, no shadow. The default stays compact for dashboards. */
export function Card({ className, soft, ...rest }: ComponentProps<"div"> & { soft?: boolean }) {
  return <div {...rest} className={cn(soft ? "rounded-3xl border border-navy-900/10 bg-white" : "rounded-2xl border border-line bg-white shadow-sm", className)} />;
}

export function SectionHeading({ eyebrow, title, className }: { eyebrow?: string; title: string; className?: string }) {
  return (
    <div className={className}>
      {eyebrow && (
        <p className="flex items-center gap-3 text-sm font-bold uppercase tracking-[0.14em] text-crimson-700">
          {eyebrow}
          <span aria-hidden className="h-px w-12 bg-crimson-600/60" />
        </p>
      )}
      <h2 className="mt-1 font-display text-3xl font-extrabold text-navy-900 sm:text-4xl">{title}</h2>
    </div>
  );
}

// ───────────────────────── forms ─────────────────────────

const controlClass =
  "block w-full rounded-xl border border-line bg-white px-3.5 py-2.5 text-sm text-ink shadow-sm placeholder:text-slate-400 " +
  "focus:border-navy-900 focus:outline-none focus:ring-2 focus:ring-navy-900/15 disabled:bg-slate-50 disabled:text-slate-500";

export function Input({ className, ...rest }: ComponentProps<"input">) {
  return <input {...rest} className={cn(controlClass, className)} />;
}
export function Select({ className, ...rest }: ComponentProps<"select">) {
  return <select {...rest} className={cn(controlClass, "pr-8", className)} />;
}
export function Textarea({ className, ...rest }: ComponentProps<"textarea">) {
  return <textarea {...rest} className={cn(controlClass, "min-h-24", className)} />;
}

export function Field({ label, hint, error, children, className, htmlFor }: { label: string; hint?: string; error?: string | null; children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-semibold text-navy-900">
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-muted">{hint}</p>}
      {error && (
        <p role="alert" className="mt-1 text-xs font-medium text-crimson-700">
          {error}
        </p>
      )}
    </div>
  );
}

// ───────────────────────── feedback ─────────────────────────

const TONES = {
  neutral: "bg-slate-100 text-slate-700",
  info: "bg-sky-100 text-sky-800",
  success: "bg-emerald-100 text-emerald-800",
  warning: "bg-amber-100 text-amber-800",
  danger: "bg-rose-100 text-rose-800",
  gold: "bg-gold-500/20 text-amber-900",
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone = "neutral", className, ...rest }: { tone?: Tone } & ComponentProps<"span">) {
  return <span {...rest} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold", TONES[tone], className)} />;
}

const ALERTS = {
  info: "border-sky-200 bg-sky-50 text-sky-900",
  success: "border-emerald-200 bg-emerald-50 text-emerald-900",
  warning: "border-amber-200 bg-amber-50 text-amber-900",
  danger: "border-rose-200 bg-rose-50 text-rose-900",
} as const;

export function Alert({ tone = "info", className, children, ...rest }: { tone?: keyof typeof ALERTS } & ComponentProps<"div">) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} {...rest} className={cn("rounded-xl border px-4 py-3 text-sm", ALERTS[tone], className)}>
      {children}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-5 animate-spin text-navy-900", className)} aria-hidden />;
}

/** Tone for a booking status badge. */
export const STATUS_TONE: Record<string, Tone> = {
  PENDING_PAYMENT: "warning",
  WAITING_VERIFICATION: "info",
  CONFIRMED: "success",
  ONGOING: "gold",
  COMPLETED: "neutral",
  CANCELLED: "danger",
  EXPIRED: "neutral",
};
