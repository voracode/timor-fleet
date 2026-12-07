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
 *   data-magnetic          pulled toward the pointer
 *   data-tilt              micro 3D tilt + radial spotlight that follows the pointer
 *
 * The mouse pointer itself is left alone: the browser's normal cursor is always used.
 *
 * Performance: pointer/scroll handlers only record numbers; one requestAnimationFrame per frame does all reads, then
 * all writes, and the only properties ever written are transform / opacity (+ CSS variables that feed a transform).
 *
 * Accessibility: with `prefers-reduced-motion: reduce` nothing moves — no smooth scroll, parallax, tilt or magnet;
 * content is simply visible. The effects that need a mouse never run on touch screens.
 */
export function MotionProvider() {
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    let stop = () => {};
    const apply = () => {
      stop();
      stop = start({ reduced: reduce.matches, mouse: fine.matches });
    };
    apply();
    reduce.addEventListener("change", apply);
    fine.addEventListener("change", apply);
    return () => {
      reduce.removeEventListener("change", apply);
      fine.removeEventListener("change", apply);
      stop();
    };
  }, []);

  return null;
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

function start({ reduced, mouse }: { reduced: boolean; mouse: boolean }) {
  const root = document.documentElement;
  const cleanups: Array<() => void> = [];
  const parallax = new Set<HTMLElement>();
  const progress = new Set<HTMLElement>();
  let frame = 0;
  let pointer = { x: -1000, y: -1000, seen: false };
  let lastY = window.scrollY;

  // ───────────── the single per-frame update ─────────────
  const magnets = new Map<HTMLElement, { x: number; y: number }>();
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
    const mag =
      mouse && pointer.seen
        ? [...magnets].map(([el, cur]) => {
            const r = el.getBoundingClientRect();
            const cx = r.left + r.width / 2 - cur.x;
            const cy = r.top + r.height / 2 - cur.y;
            const near = Math.abs(pointer.x - cx) < r.width / 2 + 70 && Math.abs(pointer.y - cy) < r.height / 2 + 70;
            return { el, cur, x: near ? clamp((pointer.x - cx) * 0.3, -12, 12) : 0, y: near ? clamp((pointer.y - cy) * 0.3, -10, 10) : 0 };
          })
        : [];

    // writes
    for (const { el, y } of par) el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;
    for (const { el, p } of prog) el.style.transform = el.dataset.progress === "y" ? `scale(1, ${p.toFixed(3)})` : `scale(${p.toFixed(3)}, 1)`;
    for (const m of mag) {
      if (Math.abs(m.cur.x - m.x) < 0.2 && Math.abs(m.cur.y - m.y) < 0.2) continue;
      m.cur.x = m.x;
      m.cur.y = m.y;
      m.el.style.transform = `translate3d(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px, 0)`;
    }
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
    if (mouse && !reduced) {
      for (const el of document.querySelectorAll<HTMLElement>("[data-magnetic]")) if (!magnets.has(el)) magnets.set(el, { x: 0, y: 0 });
      for (const el of magnets.keys()) if (!el.isConnected) magnets.delete(el);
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
    for (const el of magnets.keys()) el.style.transform = "";
    parallax.clear();
    progress.clear();
    magnets.clear();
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

  // ───────────── mouse-only effects ─────────────
  if (mouse && !reduced) {
    // Magnet pull + card tilt/spotlight share one pointer listener.
    let hot: HTMLElement | null = null;
    const release = () => {
      if (!hot) return;
      hot.classList.remove("is-hot");
      hot.style.removeProperty("--rx");
      hot.style.removeProperty("--ry");
      hot = null;
    };
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      pointer = { x: e.clientX, y: e.clientY, seen: true };
      const card = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-tilt]") : null;
      if (card !== hot) release();
      if (card) {
        const r = card.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width;
        const py = (e.clientY - r.top) / r.height;
        card.classList.add("is-hot");
        card.style.setProperty("--mx", `${(e.clientX - r.left).toFixed(0)}px`);
        card.style.setProperty("--my", `${(e.clientY - r.top).toFixed(0)}px`);
        card.style.setProperty("--rx", `${((0.5 - py) * 7).toFixed(2)}deg`);
        card.style.setProperty("--ry", `${((px - 0.5) * 9).toFixed(2)}deg`);
        hot = card;
      }
      schedule();
    };
    document.addEventListener("pointermove", onPointer, { passive: true });
    cleanups.push(() => {
      document.removeEventListener("pointermove", onPointer);
      release();
    });
  }

  return () => {
    for (const fn of cleanups.reverse()) fn();
  };
}
