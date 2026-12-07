"use client";

import { useEffect, useState } from "react";
import { Link } from "@/i18n/navigation";

/**
 * Phones only: a bottom action bar that slides in once the hero search has scrolled out of view, so the main action
 * is always one thumb-tap away. Animates transform/opacity only.
 */
export function MobileBookBar({ targetId, label, hint }: { targetId: string; label: string; hint: string }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const el = document.getElementById(targetId);
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setShow(!entry!.isIntersecting && entry!.boundingClientRect.top < 0), { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [targetId]);

  return (
    <div
      aria-hidden={!show}
      className={`fixed inset-x-0 bottom-0 z-30 border-t border-navy-900/10 bg-ivory/90 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md transition-[transform,opacity] duration-500 md:hidden print:hidden ${
        show ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-full opacity-0"
      }`}
    >
      <div className="mx-auto flex max-w-md items-center justify-between gap-4">
        <p className="text-sm text-muted">{hint}</p>
        <Link href="/vehicles" tabIndex={show ? 0 : -1} className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-crimson-600 px-6 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson-600">
          {label}
        </Link>
      </div>
    </div>
  );
}
