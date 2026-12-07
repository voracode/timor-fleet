"use client";

import { ArrowLeft, ArrowRight } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Horizontal scroll-snap carousel. Native touch/trackpad scrolling keeps working; the arrows scroll one card.
 * Children are server-rendered cards (<li>), so the markup stays SEO-friendly.
 */
export function FleetCarousel({ children, prevLabel, nextLabel, label }: { children: React.ReactNode; prevLabel: string; nextLabel: string; label: string }) {
  const track = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const go = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    const card = el.querySelector("li");
    const step = (card?.getBoundingClientRect().width ?? 320) + 20;
    el.scrollBy({ left: dir * step, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };

  const arrow =
    "inline-flex size-11 items-center justify-center rounded-full border border-navy-900/15 bg-white text-navy-900 transition-colors hover:bg-navy-900 hover:text-white disabled:pointer-events-none disabled:opacity-30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy-900";

  return (
    <div>
      <div className="mb-5 flex justify-end gap-2">
        <button type="button" className={arrow} onClick={() => go(-1)} disabled={edge.start} aria-label={prevLabel}>
          <ArrowLeft className="size-4" aria-hidden />
        </button>
        <button type="button" className={arrow} onClick={() => go(1)} disabled={edge.end} aria-label={nextLabel}>
          <ArrowRight className="size-4" aria-hidden />
        </button>
      </div>
      <ul
        ref={track}
        onScroll={measure}
        aria-label={label}
        className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-5 overflow-x-auto px-4 pb-4 sm:-mx-6 sm:scroll-px-6 sm:px-6"
      >
        {children}
      </ul>
    </div>
  );
}
