"use client";

import { ArrowUp } from "lucide-react";
import { useEffect, useState } from "react";
import { scrollToTop } from "./motion/scroll";

/** Round "back to top" button: fades in after the first screens of scrolling. */
export function BackToTop({ label }: { label: string }) {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > Math.max(700, window.innerHeight * 0.9));
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label={label}
      title={label}
      tabIndex={show ? 0 : -1}
      aria-hidden={!show}
      // Navy disc with a static gold outer glow; the glow (not a hard border) separates it from the navy call-to-action/footer. It only fades in; no looping animation.
      className={`fixed bottom-24 right-4 z-30 flex size-12 items-center justify-center rounded-full bg-navy-900 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14),0_0_14px_3px_rgba(212,175,55,0.55),0_0_32px_8px_rgba(212,175,55,0.25)] transition-[transform,opacity,background-color,box-shadow] duration-500 hover:bg-crimson-600 hover:shadow-[inset_0_0_0_1px_rgba(255,255,255,0.14),0_0_18px_5px_rgba(212,175,55,0.7),0_0_40px_12px_rgba(212,175,55,0.3)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-500 sm:right-6 md:bottom-8 print:hidden ${
        show ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"
      }`}
    >
      <ArrowUp className="size-5" aria-hidden />
    </button>
  );
}
