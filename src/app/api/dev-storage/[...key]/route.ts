import { NextResponse } from "next/server";
import { getContainer } from "@/server/container";
import { ApiError, handle } from "@/server/http";
import { LocalDiskStorage, verifyDevUrl } from "@/server/storage/local";
import { PURPOSE_POLICIES } from "@/server/storage/keys";
import { parseObjectKey } from "@/server/storage/keys";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { key: string[] };

function context(req: Request, key: string[]) {
  const c = getContainer();
  if (c.config.isProduction || !(c.storage instanceof LocalDiskStorage)) throw new ApiError(404, "NOT_FOUND", "Not found");
  const url = new URL(req.url);
  const objectKey = key.join("/");
  const q = url.searchParams;
  const params = {
    op: q.get("op") === "put" ? ("put" as const) : ("get" as const),
    key: objectKey,
    exp: Number(q.get("exp")),
    ct: q.get("ct") ?? undefined,
    len: q.get("len") ? Number(q.get("len")) : undefined,
  };
  if (!parseObjectKey(objectKey) || !verifyDevUrl(c.config.authSecret, params, q.get("sig") ?? "")) {
    throw new ApiError(403, "INVALID_SIGNATURE", "Invalid or expired storage URL");
  }
  return { storage: c.storage, params, objectKey };
}

/** DEV ONLY — stands in for an S3 pre-signed PUT. */
export const PUT = handle<Params>(async (req, { params }) => {
  const { storage, params: p, objectKey } = context(req, (await params).key);
  if (p.op !== "put") throw new ApiError(403, "INVALID_SIGNATURE", "Not an upload URL");
  if (req.headers.get("content-type") !== p.ct) throw new ApiError(400, "BAD_CONTENT_TYPE", "Content-Type does not match the signed URL");
  const body = new Uint8Array(await req.arrayBuffer());
  if (body.length !== p.len) throw new ApiError(400, "BAD_LENGTH", "Body size does not match the signed URL");
  const max = Math.max(...Object.values(PURPOSE_POLICIES).map((x) => x.maxBytes));
  if (body.length > max) throw new ApiError(413, "FILE_TOO_LARGE", "File too large");
  await storage.write(objectKey, body);
  return new NextResponse(null, { status: 200 });
});

/** DEV ONLY — stands in for an S3 pre-signed GET. */
export const GET = handle<Params>(async (req, { params }) => {
  const { storage, params: p, objectKey } = context(req, (await params).key);
  if (p.op !== "get") throw new ApiError(403, "INVALID_SIGNATURE", "Not a download URL");
  const file = await storage.read(objectKey);
  if (!file) throw new ApiError(404, "NOT_FOUND", "Not found");
  return new NextResponse(new Uint8Array(file.data), { headers: { "content-type": file.contentType, "cache-control": "private, no-store" } });
});
