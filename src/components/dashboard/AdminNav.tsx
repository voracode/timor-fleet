"use client";

import { BarChart3, CalendarRange, CarFront, ClipboardList, Globe, LayoutDashboard, MessageSquare, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { cn } from "@/components/ui";

const ITEMS = [
  { href: "/admin", key: "overview", icon: LayoutDashboard, exact: true },
  { href: "/admin/timeline", key: "timeline", icon: CalendarRange },
  { href: "/admin/bookings", key: "bookings", icon: ClipboardList },
  { href: "/admin/fleet", key: "fleet", icon: CarFront },
  { href: "/admin/customers", key: "customers", icon: Users },
  { href: "/admin/messages", key: "messages", icon: MessageSquare },
  { href: "/admin/reports", key: "reports", icon: BarChart3, ownerOnly: true },
] as const;

export function AdminNav({ isOwner, orientation = "vertical" }: { isOwner: boolean; orientation?: "vertical" | "horizontal" }) {
  const t = useTranslations("Admin.nav");
  const pathname = usePathname();
  const items = ITEMS.filter((i) => !("ownerOnly" in i && i.ownerOnly) || isOwner);

  return (
    <nav aria-label={t("title")} className={cn("flex gap-1", orientation === "vertical" ? "flex-col" : "overflow-x-auto pb-1")}>
      {items.map(({ href, key, icon: Icon, ...rest }) => {
        const active = "exact" in rest && rest.exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors",
              active ? "bg-navy-900 text-white" : "text-slate-700 hover:bg-slate-100",
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden />
            {t(key)}
          </Link>
        );
      })}
      <Link href="/" className="mt-1 flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-semibold text-muted hover:bg-slate-100">
        <Globe className="size-4 shrink-0" aria-hidden />
        {t("backToSite")}
      </Link>
    </nav>
  );
}
