/**
 * S3-compatible private storage (AWS S3 / Cloudflare R2 / MinIO) with pre-signed URLs.
 * The bucket must have NO public access; every read goes through a short-lived signed GET.
 */
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { AppConfig } from "../config";

export interface ObjectStorage {
  presignUpload(
    key: string,
    opts: { contentType: string; contentLength: number; expiresSec: number },
  ): Promise<{ url: string; headers: Record<string, string> }>;
  presignDownload(key: string, opts: { expiresSec: number }): Promise<string>;
  /** Metadata of an uploaded object, or null if it does not exist. */
  head(key: string): Promise<{ size: number; contentType?: string } | null>;
}

export class S3ObjectStorage implements ObjectStorage {
  private client: S3Client;
  private bucket: string;

  constructor(cfg: NonNullable<AppConfig["s3"]>) {
    this.bucket = cfg.bucket;
    this.client = new S3Client({
      region: cfg.region,
      endpoint: cfg.endpoint,
      // Path-style is required by MinIO and works with R2; AWS S3 ignores it when no custom endpoint is set.
      forcePathStyle: Boolean(cfg.endpoint),
      credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
      // Newer SDKs add CRC32 checksum headers to presigned requests, which R2/MinIO and browsers reject.
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
    });
  }

  async presignUpload(key: string, o: { contentType: string; contentLength: number; expiresSec: number }) {
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: o.contentType,
      ContentLength: o.contentLength,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: o.expiresSec,
      // Bind the content type and exact size into the signature so the URL can't be reused for a
      // different file type or a larger upload.
      signableHeaders: new Set(["content-type", "content-length"]),
    });
    return { url, headers: { "Content-Type": o.contentType } };
  }

  async presignDownload(key: string, o: { expiresSec: number }) {
    return getSignedUrl(this.client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: o.expiresSec,
    });
  }

  async head(key: string) {
    try {
      const res = await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: res.ContentLength ?? 0, contentType: res.ContentType };
    } catch (err) {
      const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404 || (err as { name?: string }).name === "NotFound") return null;
      throw err;
    }
  }
}

/** In-memory storage for tests and local development without a bucket. */
export class FakeObjectStorage implements ObjectStorage {
  objects = new Map<string, { size: number; contentType?: string }>();

  async presignUpload(key: string, o: { contentType: string; contentLength: number; expiresSec: number }) {
    return { url: `https://fake-storage.test/upload/${key}?expires=${o.expiresSec}`, headers: { "Content-Type": o.contentType } };
  }
  async presignDownload(key: string, o: { expiresSec: number }) {
    return `https://fake-storage.test/download/${key}?expires=${o.expiresSec}`;
  }
  async head(key: string) {
    return this.objects.get(key) ?? null;
  }
  /** Test helper: pretend the browser finished the upload. */
  simulateUpload(key: string, size = 100_000, contentType = "image/webp") {
    this.objects.set(key, { size, contentType });
  }
}
