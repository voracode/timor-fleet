import { Mail, Phone } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { MessageActions } from "@/components/dashboard/MessageActions";
import { Empty, PageTitle } from "@/components/dashboard/ui";
import { Badge, Card, cn } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { localeNames, toLocale, type Locale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/datetime/format";
import { requireStaff } from "@/server/auth/guards";
import { getContainer } from "@/server/container";
import { listContactMessages, type MessageFilter } from "@/server/services/contact";

const FILTERS = ["open", "handled", "all"] as const satisfies readonly MessageFilter[];

export default async function AdminMessagesPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ filter?: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await requireStaff(locale, "/admin/messages");
  const sp = await searchParams;
  const t = await getTranslations("Admin.messages");

  const filter = (FILTERS as readonly string[]).includes(sp.filter ?? "") ? (sp.filter as MessageFilter) : "open";
  const messages = await listContactMessages(getContainer().db, filter);
  const label = { open: t("filterOpen"), handled: t("filterHandled"), all: t("filterAll") };

  return (
    <>
      <PageTitle title={t("title")} />
      <nav className="mb-4 flex gap-2" aria-label={t("title")}>
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={{ pathname: "/admin/messages", query: { filter: f } }}
            aria-current={f === filter ? "true" : undefined}
            className={cn("rounded-full border px-4 py-1.5 text-sm font-semibold", f === filter ? "border-navy-900 bg-navy-900 text-white" : "border-line bg-white text-navy-900 hover:bg-surface")}
          >
            {label[f]}
          </Link>
        ))}
      </nav>

      {messages.length === 0 ? (
        <Empty>{t("none")}</Empty>
      ) : (
        <ul className="grid gap-4">
          {messages.map((m) => (
            <li key={m.id}>
              <Card className="grid gap-4 p-5 lg:grid-cols-[1fr_auto]">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-lg font-bold text-navy-900">{m.name}</h2>
                    <Badge tone="neutral">{localeNames[m.locale as Locale] ?? m.locale}</Badge>
                    {m.handledAt && <Badge tone="success">{t("handledOn", { date: formatDateTime(m.handledAt, locale, "dateTime") })}</Badge>}
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-700">
                    <a href={`mailto:${m.email}`} className="inline-flex items-center gap-1.5 underline-offset-2 hover:underline">
                      <Mail className="size-4" aria-hidden />
                      {m.email}
                    </a>
                    {m.phone && (
                      <a href={`tel:${m.phone.replace(/[^+\d]/g, "")}`} className="inline-flex items-center gap-1.5 underline-offset-2 hover:underline">
                        <Phone className="size-4" aria-hidden />
                        {m.phone}
                      </a>
                    )}
                  </p>
                  {m.subject && <p className="mt-3 font-semibold text-navy-900">{m.subject}</p>}
                  <p className={cn("whitespace-pre-line break-words text-sm text-slate-700", m.subject ? "mt-1" : "mt-3")}>{m.message}</p>
                  <p className="mt-3 text-xs text-muted">{formatDateTime(m.createdAt, locale, "dateTime")}</p>
                </div>
                <div className="lg:min-w-44">
                  <MessageActions id={m.id} handled={m.handledAt !== null} />
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
