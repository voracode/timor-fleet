/**
 * Decorative "contour map" lines (a nod to Timor-Leste's mountains). Pure SVG, generated once from a formula, so it
 * is crisp at any size and weighs almost nothing. Colour comes from `currentColor`.
 */
const RINGS = 11;
const POINTS = 96;

function ring(index: number): string {
  const base = 70 + index * 34;
  const phase = index * 0.7;
  const pts: string[] = [];
  for (let i = 0; i < POINTS; i++) {
    const a = (i / POINTS) * Math.PI * 2;
    const r = base * (1 + 0.09 * Math.sin(3 * a + phase) + 0.05 * Math.sin(5 * a - phase * 1.3) + 0.025 * Math.sin(8 * a + phase));
    pts.push(`${(500 + r * 1.25 * Math.cos(a)).toFixed(1)} ${(500 + r * Math.sin(a)).toFixed(1)}`);
  }
  return `M${pts.join("L")}Z`;
}

const PATHS = Array.from({ length: RINGS }, (_, i) => ring(i));

export function Topography({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 1000 1000" fill="none" stroke="currentColor" strokeWidth="1.2" className={className} aria-hidden="true" focusable="false">
      {PATHS.map((d, i) => (
        <path key={i} d={d} vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}
