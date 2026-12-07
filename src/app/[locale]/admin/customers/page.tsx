import { Search } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CustomerActions } from "@/components/dashboard/CustomerActions";
import { Empty, PageTitle } from "@/components/dashboard/ui";
import { Badge, Button, Card, Input, cn } from "@/components/ui";
import { Link, getPathname } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { formatDateTime } from "@/lib/datetime/format";
import { requireStaff } from "@/server/auth/guards";
import { getContainer } from "@/server/container";
import { listCustomersAdmin } from "@/server/services/admin-read";

const FILTERS = ["pending", "blacklisted", "all"] as const;

export default async function AdminCustomersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ filter?: string; q?: string }> }) {
  const locale = toLocale((await params).locale);
  setRequestLocale(locale);
  await requireStaff(locale, "/admin/customers");
  const sp = await searchParams;
  const t = await getTranslations("Admin.customers");

  const filter = (FILTERS as readonly string[]).includes(sp.filter ?? "") ? (sp.filter as (typeof FILTERS)[number]) : "pending";
  const customers = await listCustomersAdmin(getContainer().db, { filter, q: sp.q });
  const label = { pending: t("filterPending"), blacklisted: t("filterBlacklisted"), all: t("filterAll") };

  return (
    <>
      <PageTitle title={t("title")} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <nav className="flex gap-2" aria-label={t("title")}>
          {FILTERS.map((f) => (
            <Link key={f} href={{ pathname: "/admin/customers", query: { filter: f, ...(sp.q ? { q: sp.q } : {}) } }} aria-current={f === filter ? "true" : undefined}
              className={cn("rounded-full border px-4 py-1.5 text-sm font-semibold", f === filter ? "border-navy-900 bg-navy-900 text-white" : "border-line bg-white text-navy-900 hover:bg-surface")}>
              {label[f]}
            </Link>
          ))}
        </nav>
        <form action={getPathname({ href: "/admin/customers", locale })} method="get" className="flex min-w-60 flex-1 gap-2">
          <input type="hidden" name="filter" value={filter} />
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <Input name="q" defaultValue={sp.q ?? ""} placeholder={t("search")} className="pl-10" />
          </div>
          <Button type="submit" variant="dark">OK</Button>
        </form>
      </div>

      {customers.length === 0 ? (
        <Empty>{t("none")}</Empty>
      ) : (
        <ul className="grid gap-4">
          {customers.map((c) => {
            const p = c.customerProfile;
            const kyc = !p?.ktpObjectKey ? t("notSubmitted") : p.isVerified ? t("verified") : t("waiting");
            return (
              <li key={c.id}>
                <Card className="grid gap-4 p-5 lg:grid-cols-[1fr_1.4fr]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-display text-lg font-bold text-navy-900">{c.name}</h2>
                      <Badge tone={p?.isVerified ? "success" : p?.ktpObjectKey ? "warning" : "neutral"}>{kyc}</Badge>
                      {p?.isBlacklisted && <Badge tone="danger">{t("blacklisted")}</Badge>}
                    </div>
                    <p className="mt-1 text-sm text-slate-700">{c.email}</p>
                    <p className="text-sm text-slate-700">{c.phone}</p>
                    <p className="mt-2 text-xs text-muted">{t("bookings")}: {c._count.bookings} · {formatDateTime(c.createdAt, locale, "date")}</p>
                  </div>
                  <CustomerActions
                    customerId={c.id}
                    idKey={p?.ktpObjectKey ?? null}
                    licenceKey={p?.simObjectKey ?? null}
                    isVerified={p?.isVerified ?? false}
                    isBlacklisted={p?.isBlacklisted ?? false}
                    blacklistReason={p?.blacklistReason ?? null}
                  />
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
