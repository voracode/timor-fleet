"use client";

import Lenis from "lenis";
import { useEffect } from "react";
import { registerLenis } from "./scroll";

/**
 * One small engine for every interaction on the public site. Pages only add data attributes:
 *
 *   data-reveal            fade-in + slide-up once, when scrolled into view   (data-reveal style --d for a stagger delay)
 *   data-parallax="0.12"   moves at a different speed than the scroll (negative = opposite direction)
 *   data-progress="x|y"    a line that "draws" as the section scrolls past
 *
 * Nothing reacts to the mouse pointer: no custom cursor, tilt, spotlight or magnetic buttons.
 *
 * Performance: scroll handlers only record numbers; one requestAnimationFrame per frame does all reads, then
 * all writes, and the only properties ever written are transform / opacity.
 *
 * Accessibility: with `prefers-reduced-motion: reduce` nothing moves — no smooth scroll or parallax;
 * content is simply visible.
 */
export function MotionProvider() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let stop = () => {};
    const apply = () => {
      stop();
      stop = start({ reduced: reduce.matches });
    };
    apply();
    reduce.addEventListener("change", apply);
    return () => {
      reduce.removeEventListener("change", apply);
      stop();
    };
  }, []);

  return null;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function start({ reduced }: { reduced: boolean }) {
  const root = document.documentElement;
  const cleanups: Array<() => void> = [];
  const parallax = new Set<HTMLElement>();
  const progress = new Set<HTMLElement>();
  let frame = 0;
  let lastY = window.scrollY;

  // ───────────── the single per-frame update ─────────────
  const tick = () => {
    frame = 0;
    const vh = window.innerHeight;

    // reads
    const par = [...parallax].map((el) => {
      const box = (el.parentElement ?? el).getBoundingClientRect();
      const speed = Number(el.dataset.parallax) || 0;
      return { el, y: clamp(-(box.top + box.height / 2 - vh / 2) * speed, -240, 240) };
    });
    const prog = [...progress].map((el) => {
      const box = (el.parentElement ?? el).getBoundingClientRect();
      return { el, p: clamp((vh * 0.78 - box.top) / Math.max(box.height, 1), 0, 1) };
    });

    // writes
    for (const { el, y } of par) el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
    for (const { el, p } of prog) el.style.transform = el.dataset.progress === "y" ? `scale(1, ${p.toFixed(3)})` : `scale(${p.toFixed(3)}, 1)`;
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(tick);
  };

  // ───────────── header state: hairline after scrolling, slide away while reading down ─────────────
  const onScroll = () => {
    const y = window.scrollY;
    root.dataset.scrolled = y > 8 ? "1" : "";
    if (!reduced) {
      const goingDown = y > lastY + 4;
      const goingUp = y < lastY - 4;
      if (y < 120 || goingUp) root.dataset.nav = "";
      else if (goingDown && !document.querySelector("[data-menu-open]")) root.dataset.nav = "hidden";
    }
    lastY = y;
    schedule();
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  onScroll();
  cleanups.push(() => {
    window.removeEventListener("scroll", onScroll);
    window.removeEventListener("resize", schedule);
    root.dataset.scrolled = "";
    root.dataset.nav = "";
  });

  // ───────────── scroll-triggered elements (also picks up content that arrives after navigation) ─────────────
  root.classList.toggle("motion", !reduced);
  cleanups.push(() => root.classList.remove("motion"));

  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const el = e.target as HTMLElement;
        if (el.hasAttribute("data-reveal")) {
          if (e.isIntersecting) {
            el.classList.add("is-in");
            io.unobserve(el);
          }
        } else if (el.hasAttribute("data-parallax")) {
          if (e.isIntersecting) parallax.add(el);
          else parallax.delete(el);
          schedule();
        } else if (el.hasAttribute("data-progress")) {
          if (e.isIntersecting) progress.add(el);
          else progress.delete(el);
          schedule();
        }
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.01 },
  );
  const seen = new WeakSet<Element>();
  const scan = () => {
    for (const el of document.querySelectorAll<HTMLElement>("[data-reveal], [data-parallax], [data-progress]")) {
      if (seen.has(el)) continue;
      seen.add(el);
      if (reduced) continue; // reduced motion: nothing is observed, so nothing is hidden or moved
      io.observe(el);
    }
  };
  scan();
  let scanQueued = false;
  const mo = new MutationObserver(() => {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => {
      scanQueued = false;
      scan();
    });
  });
  mo.observe(document.body, { childList: true, subtree: true });
  cleanups.push(() => {
    mo.disconnect();
    io.disconnect();
    if (frame) cancelAnimationFrame(frame);
    for (const el of parallax) el.style.transform = "";
    for (const el of progress) el.style.transform = "";
    parallax.clear();
    progress.clear();
  });

  // ───────────── smooth scrolling ─────────────
  if (!reduced) {
    const lenis = new Lenis({ lerp: 0.1, anchors: true });
    let raf = 0;
    const loop = (time: number) => {
      lenis.raf(time);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    registerLenis(lenis);
    cleanups.push(() => {
      registerLenis(null);
      cancelAnimationFrame(raf);
      lenis.destroy();
    });
  }

  return () => {
    for (const fn of cleanups.reverse()) fn();
  };
}
