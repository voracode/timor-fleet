"use client";

import { Eraser } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { Button } from "@/components/ui";

export type SignaturePadHandle = {
  isEmpty(): boolean;
  /** PNG of the signature on a white background. */
  toBlob(): Promise<Blob>;
  clear(): void;
};

/** Finger / stylus / mouse signature capture on a canvas (pointer events, so it works on phones and desktops). */
export function SignaturePad({ ref, placeholder, clearLabel }: { ref: Ref<SignaturePadHandle>; placeholder: string; clearLabel: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [empty, setEmpty] = useState(true);
  const emptyRef = useRef(true);

  function paintBackground() {
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 3 * (window.devicePixelRatio || 1);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }

  function resize() {
    const c = canvasRef.current;
    if (!c) return;
    const ratio = window.devicePixelRatio || 1;
    const rect = c.getBoundingClientRect();
    c.width = Math.round(rect.width * ratio);
    c.height = Math.round(rect.height * ratio);
    paintBackground();
    emptyRef.current = true;
    setEmpty(true);
  }

  useEffect(() => {
    resize();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const point = (e: React.PointerEvent) => {
    const c = canvasRef.current!;
    const rect = c.getBoundingClientRect();
    const ratio = c.width / rect.width;
    return { x: (e.clientX - rect.left) * ratio, y: (e.clientY - rect.top) * ratio };
  };

  useImperativeHandle(ref, () => ({
    isEmpty: () => emptyRef.current,
    clear: () => {
      paintBackground();
      emptyRef.current = true;
      setEmpty(true);
    },
    toBlob: () => new Promise<Blob>((resolve, reject) => canvasRef.current!.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/png")),
  }));

  return (
    <div className="grid gap-2">
      <div className="relative">
        <canvas
          ref={canvasRef}
          aria-label={placeholder}
          className="h-40 w-full touch-none rounded-xl border-2 border-dashed border-slate-300 bg-white"
          onPointerDown={(e) => {
            try {
              e.currentTarget.setPointerCapture(e.pointerId); // keeps the stroke if the pointer leaves the canvas
            } catch {
              /* not capturable (e.g. synthetic events) — drawing still works */
            }
            drawing.current = true;
            last.current = point(e);
          }}
          onPointerMove={(e) => {
            if (!drawing.current || !last.current) return;
            const ctx = canvasRef.current!.getContext("2d")!;
            const p = point(e);
            ctx.beginPath();
            ctx.moveTo(last.current.x, last.current.y);
            ctx.lineTo(p.x, p.y);
            ctx.stroke();
            last.current = p;
            if (emptyRef.current) {
              emptyRef.current = false;
              setEmpty(false);
            }
          }}
          onPointerUp={() => {
            drawing.current = false;
            last.current = null;
          }}
          onPointerCancel={() => {
            drawing.current = false;
            last.current = null;
          }}
        />
        {empty && <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm text-slate-400">{placeholder}</span>}
      </div>
      <Button type="button" variant="ghost" size="sm" className="justify-self-start" onClick={() => { paintBackground(); emptyRef.current = true; setEmpty(true); }}>
        <Eraser className="size-4" aria-hidden />
        {clearLabel}
      </Button>
    </div>
  );
}
