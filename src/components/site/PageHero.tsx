import type { ReactNode } from "react";
import { Container, cn } from "@/components/ui";
import { Reveal } from "./motion/Reveal";
import { Ridges } from "./motion/Ridges";

/**
 * Header band for inner pages: soft gold-to-ivory wash, a faint mountain ridge and an eyebrow / title / lead block.
 * `overlap` leaves room at the bottom so the next block (e.g. the search card) can be pulled up over the band.
 */
export function PageHero({
  eyebrow,
  title,
  lead,
  overlap = false,
  className,
  children,
}: {
  eyebrow?: string;
  title: string;
  lead?: ReactNode;
  overlap?: boolean;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <section className={cn("relative isolate overflow-clip bg-gradient-to-b from-gold-500/[0.12] via-ivory to-ivory", className)}>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[80%] text-navy-900/[0.07]">
        <Ridges layer={2} className="size-full" />
      </div>
      <Container className={cn("pt-12 md:pt-16", overlap ? "pb-28 md:pb-32" : "pb-14 md:pb-16")}>
        <Reveal className="max-w-3xl">
          {eyebrow && (
            <p className="flex items-center gap-3 text-xs font-semibold uppercase tracking-[0.2em] text-gold-700">
              <span aria-hidden className="h-px w-10 bg-gold-500" />
              {eyebrow}
            </p>
          )}
          <h1 className={cn("display text-balance text-4xl text-navy-900 md:text-5xl", eyebrow && "mt-5")}>{title}</h1>
          {lead && <p className="mt-4 max-w-2xl text-pretty text-base text-muted md:text-lg">{lead}</p>}
        </Reveal>
        {children}
      </Container>
    </section>
  );
}
