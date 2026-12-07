"use client";

import { useLocale, useTranslations } from "next-intl";
import { useId, useState } from "react";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import { api } from "@/lib/api-client";
import { localeNames, locales } from "@/i18n/routing";
import { useApiError } from "@/lib/use-api-error";

/** Sign in / create account (customers). Calls onSuccess after the session cookie is set. */
export function AuthForm({ onSuccess, initialMode = "signIn" }: { onSuccess: () => void; initialMode?: "signIn" | "register" }) {
  const t = useTranslations("Auth");
  const describe = useApiError();
  const locale = useLocale();
  const id = useId();
  const [mode, setMode] = useState(initialMode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", email: "", phone: "", password: "", preferredLocale: locale });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "signIn") await api("/api/auth/login", { body: { email: form.email, password: form.password } });
      else await api("/api/auth/register", { body: form });
      onSuccess();
    } catch (err) {
      setError(describe(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate={false}>
      <h2 className="font-display text-xl font-bold text-navy-900">{mode === "signIn" ? t("signInTitle") : t("registerTitle")}</h2>
      {mode === "register" && (
        <>
          <Field label={t("name")} htmlFor={`${id}-name`}>
            <Input id={`${id}-name`} required minLength={2} autoComplete="name" value={form.name} onChange={set("name")} />
          </Field>
          <Field label={t("phone")} htmlFor={`${id}-phone`}>
            <Input id={`${id}-phone`} type="tel" required minLength={6} autoComplete="tel" placeholder="+670 7700 0000" value={form.phone} onChange={set("phone")} />
          </Field>
        </>
      )}
      <Field label={t("email")} htmlFor={`${id}-email`}>
        <Input id={`${id}-email`} type="email" required autoComplete="email" value={form.email} onChange={set("email")} />
      </Field>
      <Field label={t("password")} htmlFor={`${id}-pw`} hint={mode === "register" ? t("passwordHint") : undefined}>
        <Input id={`${id}-pw`} type="password" required minLength={mode === "register" ? 10 : 1} autoComplete={mode === "signIn" ? "current-password" : "new-password"} value={form.password} onChange={set("password")} />
      </Field>
      {mode === "register" && (
        <Field label={t("language")} htmlFor={`${id}-lang`}>
          <Select id={`${id}-lang`} value={form.preferredLocale} onChange={set("preferredLocale")}>
            {locales.map((l) => (
              <option key={l} value={l}>
                {localeNames[l]}
              </option>
            ))}
          </Select>
        </Field>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
      <Button type="submit" loading={busy} size="lg">
        {busy ? t("working") : mode === "signIn" ? t("submitSignIn") : t("submitRegister")}
      </Button>
      <p className="text-center text-sm text-muted">
        {mode === "signIn" ? t("noAccount") : t("haveAccount")}{" "}
        <button type="button" onClick={() => { setMode(mode === "signIn" ? "register" : "signIn"); setError(null); }} className="font-semibold text-crimson-700 underline-offset-2 hover:underline">
          {mode === "signIn" ? t("switchToRegister") : t("switchToSignIn")}
        </button>
      </p>
    </form>
  );
}
