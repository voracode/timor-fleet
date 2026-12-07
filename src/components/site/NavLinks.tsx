"use client";

import { Link, usePathname } from "@/i18n/navigation";

/** Main navigation links; the page you are on gets a crimson underline and aria-current. */
export function NavLinks({ items }: { items: ReadonlyArray<{ href: string; label: string }> }) {
  const pathname = usePathname();
  return (
    <>
      {items.map(({ href, label }) => {
        const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link key={href} href={href} aria-current={active ? "page" : undefined} className="nav-link py-2">
            {label}
          </Link>
        );
      })}
    </>
  );
}
