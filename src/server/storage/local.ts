/**
 * DEVELOPMENT-ONLY object storage on local disk, with HMAC-signed, expiring URLs that mimic S3 pre-signing
 * (served by /api/dev-storage). It lets the whole upload → verify → view flow work without MinIO/R2.
 * Never used in production: the container only selects it when S3 is not configured AND NODE_ENV !== "production",
 * and the route refuses to run in production.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseObjectKey } from "./keys";
import type { ObjectStorage } from "./s3";

const CONTENT_TYPES: Record<string, string> = { webp: "image/webp", jpg: "image/jpeg", png: "image/png", pdf: "application/pdf" };

export type DevUrlParams = { op: "put" | "get"; key: string; exp: number; ct?: string; len?: number };

const sign = (secret: string, p: DevUrlParams) =>
  createHmac("sha256", secret).update(`${p.op}|${p.key}|${p.exp}|${p.ct ?? ""}|${p.len ?? ""}`).digest("hex");

export function verifyDevUrl(secret: string, p: DevUrlParams, signature: string, now = Date.now()): boolean {
  if (!(p.exp * 1000 > now)) return false;
  const expected = Buffer.from(sign(secret, p));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export class LocalDiskStorage implements ObjectStorage {
  constructor(
    private readonly dir: string,
    private readonly appUrl: string,
    private readonly secret: string,
  ) {}

  private url(p: DevUrlParams): string {
    const q = new URLSearchParams({ op: p.op, exp: String(p.exp), sig: sign(this.secret, p) });
    if (p.ct) q.set("ct", p.ct);
    if (p.len !== undefined) q.set("len", String(p.len));
    return `${this.appUrl}/api/dev-storage/${p.key.split("/").map(encodeURIComponent).join("/")}?${q}`;
  }

  async presignUpload(key: string, o: { contentType: string; contentLength: number; expiresSec: number }) {
    const exp = Math.floor(Date.now() / 1000) + o.expiresSec;
    return { url: this.url({ op: "put", key, exp, ct: o.contentType, len: o.contentLength }), headers: { "Content-Type": o.contentType } };
  }

  async presignDownload(key: string, o: { expiresSec: number }) {
    return this.url({ op: "get", key, exp: Math.floor(Date.now() / 1000) + o.expiresSec });
  }

  private file(key: string): string {
    if (!parseObjectKey(key)) throw new Error("Invalid object key");
    return path.join(this.dir, ...key.split("/"));
  }

  async head(key: string) {
    try {
      const s = await stat(this.file(key));
      return { size: s.size, contentType: CONTENT_TYPES[key.split(".").pop() ?? ""] };
    } catch {
      return null;
    }
  }

  async write(key: string, data: Uint8Array) {
    const f = this.file(key);
    await mkdir(path.dirname(f), { recursive: true });
    await writeFile(f, data);
  }

  async read(key: string): Promise<{ data: Buffer; contentType: string } | null> {
    try {
      return { data: await readFile(this.file(key)), contentType: CONTENT_TYPES[key.split(".").pop() ?? ""] ?? "application/octet-stream" };
    } catch {
      return null;
    }
  }
}
