/**
 * Client-side image preparation for uploads: decode (honouring EXIF rotation), downscale, optionally burn a
 * diagonal watermark into the pixels, and re-encode small. The watermark is part of the image itself, so a
 * copy of the file that leaks can't be reused for anything but "Timor Fleet rental verification".
 *
 * The geometry (`planResize`, `watermarkTiles`) is pure and unit-tested; the canvas work runs in the browser.
 */

/** Exact wording required by the brief. */
export const KYC_WATERMARK_TEXT = "For Timor Fleet Rental Verification Only";

export const ACCEPTED_INPUT_TYPES = ["image/jpeg", "image/png", "image/webp"];
/** Don't even try to decode absurdly large files in the browser. */
export const MAX_INPUT_BYTES = 30 * 1024 * 1024;

export function planResize(width: number, height: number, maxEdge: number): { width: number; height: number; scale: number } {
  if (!(width > 0 && height > 0)) throw new RangeError("Image has no size");
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)), scale };
}

export type WatermarkTile = { x: number; y: number };

/**
 * Positions (in a coordinate system rotated by `angle` around the image centre) of watermark text tiles that
 * cover the whole image. Rows are staggered by half a tile so no part of the picture is left clean.
 */
export function watermarkTiles(width: number, height: number, textWidth: number, fontSize: number): { tiles: WatermarkTile[]; stepX: number; stepY: number } {
  const stepX = textWidth * 1.35;
  const stepY = fontSize * 3.2;
  const half = Math.hypot(width, height) / 2; // the rotated frame must cover the diagonal
  const tiles: WatermarkTile[] = [];
  let row = 0;
  for (let y = -half; y <= half + stepY; y += stepY, row++) {
    const offset = row % 2 === 0 ? 0 : stepX / 2;
    for (let x = -half - stepX + offset; x <= half + stepX; x += stepX) tiles.push({ x, y });
  }
  return { tiles, stepX, stepY };
}

export const formatBytes = (n: number): string => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export type PreparedImage = { blob: Blob; width: number; height: number; contentType: string; originalBytes: number };

export class ImageError extends Error {
  constructor(public readonly code: "NOT_AN_IMAGE" | "TOO_LARGE_INPUT" | "DECODE_FAILED" | "ENCODE_FAILED") {
    super(code);
  }
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch {
      /* fall through to <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined };
  } catch {
    throw new ImageError("DECODE_FAILED");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Prepare `file` for upload.
 * @param opts.maxBytes   target size cap (quality, then dimensions, are reduced until the result fits)
 * @param opts.watermark  text burned diagonally across the whole image; omit/null for no watermark
 */
export async function prepareImageForUpload(
  file: File,
  opts: { maxBytes: number; maxEdge?: number; watermark?: string | null },
): Promise<PreparedImage> {
  if (!file.type.startsWith("image/") || !ACCEPTED_INPUT_TYPES.includes(file.type)) throw new ImageError("NOT_AN_IMAGE");
  if (file.size > MAX_INPUT_BYTES) throw new ImageError("TOO_LARGE_INPUT");

  const decoded = await decode(file);
  try {
    let edge = opts.maxEdge ?? 1600;
    for (let attempt = 0; attempt < 6; attempt++) {
      const { width, height } = planResize(decoded.width, decoded.height, edge);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new ImageError("ENCODE_FAILED");

      ctx.drawImage(decoded.source, 0, 0, width, height);
      if (opts.watermark) drawWatermark(ctx, width, height, opts.watermark);

      // WebP is smallest; fall back to JPEG if the browser silently encodes something else (older Safari → PNG).
      for (const type of ["image/webp", "image/jpeg"]) {
        for (const quality of [0.82, 0.72, 0.62, 0.5]) {
          const blob = await toBlob(canvas, type, quality);
          if (!blob || blob.type !== type) break; // encoder unsupported for this type
          if (blob.size <= opts.maxBytes) return { blob, width, height, contentType: type, originalBytes: file.size };
        }
      }
      edge = Math.floor(edge * 0.8); // still too big: shrink and retry
    }
    throw new ImageError("ENCODE_FAILED");
  } finally {
    decoded.close();
  }
}

function drawWatermark(ctx: CanvasRenderingContext2D, width: number, height: number, text: string) {
  const fontSize = Math.max(14, Math.round(Math.min(width, height) / 16));
  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, "Segoe UI", Arial, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  const textWidth = ctx.measureText(text).width;
  const { tiles } = watermarkTiles(width, height, textWidth, fontSize);

  ctx.translate(width / 2, height / 2);
  ctx.rotate((-28 * Math.PI) / 180);
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(3, fontSize / 6);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.72)"; // white outline keeps the text readable on dark photos
  ctx.fillStyle = "rgba(166, 28, 60, 0.62)"; // brand crimson fill stays readable on pale paper
  for (const t of tiles) {
    ctx.strokeText(text, t.x, t.y);
    ctx.fillText(text, t.x, t.y);
  }
  ctx.restore();
}
