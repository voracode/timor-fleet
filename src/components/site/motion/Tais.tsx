import { useId } from "react";

/**
 * "Tais" backdrop: rows of nested diamonds inspired by Timorese woven cloth (tais). Pure SVG, tiled with a <pattern>
 * and faded toward the edges so it reads as texture, not wallpaper. Outlines use `currentColor`; every other row has
 * small brand-gold diamonds.
 *
 * Stylised — not a copy of any specific traditional pattern.
 */
export function Tais({ className, gold = 0.5 }: { className?: string; /** Opacity of the gold diamonds (0–1). Keep it low on dark bands. */ gold?: number }) {
  const id = useId().replace(/:/g, "");
  const diamond = (cx: number, cy: number, r: number) => `M${cx} ${cy - r}L${cx + r} ${cy}L${cx} ${cy + r}L${cx - r} ${cy}Z`;
  return (
    <svg viewBox="0 0 1000 1000" className={`block h-auto w-full ${className ?? ""}`} aria-hidden="true" focusable="false">
      <defs>
        <pattern id={`${id}-p`} width="80" height="80" patternUnits="userSpaceOnUse">
          {/* row 1 (outline + solid core) */}
          <path d={diamond(20, 20, 16)} fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d={diamond(60, 20, 16)} fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d={diamond(20, 20, 7)} fill="currentColor" />
          <path d={diamond(60, 20, 7)} fill="currentColor" />
          <circle cx="40" cy="20" r="1.8" fill="currentColor" />
          {/* row 2, shifted by half a tile (gold core) */}
          <path d={diamond(0, 60, 16)} fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d={diamond(40, 60, 16)} fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d={diamond(80, 60, 16)} fill="none" stroke="currentColor" strokeWidth="1.3" />
          <path d={diamond(0, 60, 7)} fill="var(--color-gold-500)" fillOpacity={gold} />
          <path d={diamond(40, 60, 7)} fill="var(--color-gold-500)" fillOpacity={gold} />
          <path d={diamond(80, 60, 7)} fill="var(--color-gold-500)" fillOpacity={gold} />
          <circle cx="20" cy="60" r="1.8" fill="currentColor" />
          <circle cx="60" cy="60" r="1.8" fill="currentColor" />
        </pattern>
        <radialGradient id={`${id}-g`}>
          <stop offset="0.35" stopColor="#fff" />
          <stop offset="1" stopColor="#000" />
        </radialGradient>
        <mask id={`${id}-m`}>
          <rect width="1000" height="1000" fill={`url(#${id}-g)`} />
        </mask>
      </defs>
      <rect width="1000" height="1000" fill={`url(#${id}-p)`} mask={`url(#${id}-m)`} />
    </svg>
  );
}
