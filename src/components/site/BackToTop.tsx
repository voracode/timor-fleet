"use client";

import { ArrowUp } from "lucide-react";
import { useEffect, useState } from "react";
import { scrollToTop } from "./motion/scroll";

/** Round "back to top" button: fades in after the first screens of scrolling. Animates transform/opacity only. */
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
      data-show={show ? "1" : "0"}
      // White edge + gold halo keep it visible on ivory AND on the navy call-to-action/footer; the ring pulses while shown.
      className={`btt fixed bottom-24 right-4 z-30 flex size-12 items-center justify-center rounded-full border border-white/70 bg-navy-900 text-white shadow-[0_0_0_3px_rgba(212,175,55,0.4),0_10px_28px_rgba(15,23,42,0.35)] transition-[transform,opacity,background-color] duration-500 hover:bg-crimson-600 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gold-500 sm:right-6 md:bottom-8 print:hidden ${
        show ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-4 opacity-0"
      }`}
    >
      <ArrowUp className="size-5" aria-hidden />
    </button>
  );
}
