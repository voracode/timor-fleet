"use client";

import { CheckCircle2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Alert, Button, Field, Input, Textarea } from "@/components/ui";
import { api } from "@/lib/api-client";
import { useApiError } from "@/lib/use-api-error";

const MAX_MESSAGE = 2000;
const EMPTY = { name: "", email: "", phone: "", subject: "", message: "", website: "" };

/** "Send us a message" form. No account needed; the message lands in the back-office inbox. */
export function ContactForm() {
  const t = useTranslations("ContactForm");
  const describe = useApiError();
  const locale = useLocale();
  const id = useId();
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/contact", { body: { ...form, locale } });
      setSent(true);
      setForm(EMPTY);
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div role="status" className="flex h-full flex-col items-start justify-center gap-4 py-6">
        <span className="flex size-14 items-center justify-center rounded-full border border-gold-500/50 bg-gold-500/10 text-gold-700">
          <CheckCircle2 className="size-7" aria-hidden />
        </span>
        <h2 className="display text-3xl text-navy-900">{t("successTitle")}</h2>
        <p className="max-w-md text-slate-700">{t("successBody")}</p>
        <Button type="button" variant="outline" onClick={() => setSent(false)}>
          {t("sendAnother")}
        </Button>
      </div>
    );
  }

  const optional = ` (${t("optional")})`;
  return (
    <form onSubmit={submit} className="grid gap-5">
      <div>
        <h2 className="display text-3xl text-navy-900">{t("title")}</h2>
        <p className="mt-2 text-muted">{t("intro")}</p>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label={t("name")} htmlFor={`${id}-name`}>
          <Input id={`${id}-name`} className="h-12" required minLength={2} maxLength={120} autoComplete="name" value={form.name} onChange={set("name")} />
        </Field>
        <Field label={t("email")} htmlFor={`${id}-email`}>
          <Input id={`${id}-email`} className="h-12" type="email" required maxLength={254} autoComplete="email" value={form.email} onChange={set("email")} />
        </Field>
        <Field label={t("phone") + optional} htmlFor={`${id}-phone`}>
          <Input id={`${id}-phone`} className="h-12" type="tel" maxLength={32} autoComplete="tel" placeholder="+670 7700 0000" value={form.phone} onChange={set("phone")} />
        </Field>
        <Field label={t("subject") + optional} htmlFor={`${id}-subject`}>
          <Input id={`${id}-subject`} className="h-12" maxLength={160} placeholder={t("subjectPlaceholder")} value={form.subject} onChange={set("subject")} />
        </Field>
      </div>

      <Field label={t("message")} htmlFor={`${id}-message`} hint={`${form.message.length} / ${MAX_MESSAGE}`}>
        <Textarea id={`${id}-message`} className="min-h-36" required minLength={10} maxLength={MAX_MESSAGE} placeholder={t("messagePlaceholder")} value={form.message} onChange={set("message")} />
      </Field>

      {/* Honeypot: invisible to people and screen readers, tempting to bots. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} />
        </label>
      </div>

      {error && <Alert tone="danger">{error}</Alert>}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <Button type="submit" size="lg" loading={busy}>
          {busy ? t("sending") : t("send")}
        </Button>
        <p className="text-xs text-muted">{t("privacy")}</p>
      </div>
    </form>
  );
}
