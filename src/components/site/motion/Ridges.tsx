/**
 * Layered mountain ridges (Timor-Leste's skyline) as pure SVG: a scenic backdrop that needs no photograph.
 * Stack three layers with different `layer` values (1 = far, 3 = near) and colours/opacities. Colour is `currentColor`.
 */
const PATHS = {
  1: "M0 220 C120 170 220 120 330 150 C430 178 500 90 620 100 C740 110 800 190 920 170 C1040 150 1120 80 1240 110 C1340 135 1400 170 1440 160 L1440 320 L0 320 Z",
  2: "M0 250 C100 210 200 200 300 225 C420 255 520 160 640 170 C760 180 860 250 980 235 C1100 220 1200 160 1320 185 C1380 198 1420 215 1440 210 L1440 320 L0 320 Z",
  3: "M0 285 C140 255 260 270 380 285 C520 302 640 250 780 262 C920 274 1040 305 1180 290 C1300 278 1380 262 1440 268 L1440 320 L0 320 Z",
} as const;

export function Ridges({ layer, className }: { layer: 1 | 2 | 3; className?: string }) {
  return (
    <svg viewBox="0 0 1440 320" preserveAspectRatio="none" fill="currentColor" className={className} aria-hidden="true" focusable="false">
      <path d={PATHS[layer]} />
    </svg>
  );
}
