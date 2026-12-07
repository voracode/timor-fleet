"use client";

import { useEffect, useState } from "react";

/** Seconds remaining until `expiresAtIso` (never negative), ticking once a second. `null` while there is no deadline. */
export function useCountdown(expiresAtIso: string | null): number | null {
  const compute = () => (expiresAtIso ? Math.max(0, Math.ceil((new Date(expiresAtIso).getTime() - Date.now()) / 1000)) : null);
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    setLeft(compute());
    if (!expiresAtIso) return;
    const id = setInterval(() => setLeft(compute()), 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expiresAtIso]);

  return left;
}

export const formatCountdown = (seconds: number): string => `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
