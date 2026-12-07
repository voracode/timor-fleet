import type { CSSProperties, ElementType, ReactNode } from "react";

/** Fade-in + slide-up when scrolled into view (handled by MotionProvider). `delay` is a stagger step (×90 ms). */
export function Reveal({
  as: Tag = "div",
  delay = 0,
  className,
  children,
}: {
  as?: ElementType;
  delay?: number;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Tag data-reveal="" className={className} style={delay ? ({ "--d": `${delay * 90}ms` } as CSSProperties) : undefined}>
      {children}
    </Tag>
  );
}
