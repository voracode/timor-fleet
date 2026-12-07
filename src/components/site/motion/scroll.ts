import type Lenis from "lenis";

/** The active smooth-scroll instance (set by MotionProvider), so other components can scroll through it. */
let lenis: Lenis | null = null;

export function registerLenis(instance: Lenis | null) {
  lenis = instance;
}

/** Smoothly scroll to the top; instant when the visitor prefers reduced motion. */
export function scrollToTop() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (lenis && !reduced) lenis.scrollTo(0, { duration: 1.2 });
  else window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
}
