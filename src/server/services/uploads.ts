import { z } from "zod";
import { isStaff, type Actor } from "../actor";
import { writeAudit } from "../audit";
import type { AuthUser } from "../auth/session";
import type { Db } from "../db";
import { Errors } from "../http";
import { PURPOSE_POLICIES, UPLOAD_PURPOSES, buildObjectKey, parseObjectKey, type UploadPurpose } from "../storage/keys";
import type { ObjectStorage } from "../storage/s3";

export const UPLOAD_URL_TTL_SEC = 300;
export const DOWNLOAD_URL_TTL_SEC = 300;

export const presignInput = z.object({
  purpose: z.enum(UPLOAD_PURPOSES),
  contentType: z.string().min(1).max(100),
  /** Exact byte size of the file about to be uploaded (after client-side compression). */
  size: z.number().int().positive(),
  bookingId: z.string().uuid().optional(),
});
export type PresignInput = z.infer<typeof presignInput>;

type Deps = { db: Db; storage: ObjectStorage };

/** Issue a short-lived, single-object upload URL. The key is chosen by the server. */
export async function createUploadSlot(deps: Deps, user: AuthUser, input: PresignInput, now = new Date()) {
  const policy = PURPOSE_POLICIES[input.purpose];
  if (!policy.roles.includes(user.role)) throw Errors.forbidden();
  if (!policy.contentTypes.includes(input.contentType)) {
    throw Errors.unprocessable("CONTENT_TYPE_NOT_ALLOWED", `Allowed types: ${policy.contentTypes.join(", ")}`);
  }
  if (input.size > policy.maxBytes) {
    throw Errors.unprocessable("FILE_TOO_LARGE", `Maximum size is ${Math.floor(policy.maxBytes / 1024)} KB`);
  }
  if (policy.needsBooking) {
    if (!input.bookingId) throw Errors.unprocessable("BOOKING_REQUIRED", "bookingId is required for this upload");
    await assertBookingAccess(deps.db, user, input.bookingId);
  }

  const key = buildObjectKey(input.purpose, {
    userId: user.id,
    bookingId: input.bookingId,
    contentType: input.contentType,
    now,
  });
  const signed = await deps.storage.presignUpload(key, {
    contentType: input.contentType,
    contentLength: input.size,
    expiresSec: UPLOAD_URL_TTL_SEC,
  });
  return { key, method: "PUT" as const, url: signed.url, headers: signed.headers, expiresInSec: UPLOAD_URL_TTL_SEC, maxBytes: policy.maxBytes };
}

/**
 * Confirm that a key we issued really exists in storage with an acceptable size/type. Call before
 * persisting the key anywhere (profile, payment, handover). Because upload slots can't strictly cap
 * size on every provider, this is the authoritative size check.
 */
export async function assertUploaded(storage: ObjectStorage, key: string, purpose: UploadPurpose) {
  const policy = PURPOSE_POLICIES[purpose];
  const meta = await storage.head(key);
  if (!meta) throw Errors.unprocessable("UPLOAD_MISSING", "The file has not been uploaded");
  if (meta.size > policy.maxBytes) throw Errors.unprocessable("FILE_TOO_LARGE", "Uploaded file is too large");
  if (meta.contentType && !policy.contentTypes.includes(meta.contentType)) {
    throw Errors.unprocessable("CONTENT_TYPE_NOT_ALLOWED", "Uploaded file type is not allowed");
  }
  return meta;
}

/** Short-lived signed download URL for a stored file, after an authorization check. KYC access is audited. */
export async function createDownloadUrl(deps: Deps, user: AuthUser, key: string, ip?: string | null) {
  const parsed = parseObjectKey(key);
  if (!parsed) throw Errors.badRequest("Invalid file key");
  const actor: Actor = { kind: "user", id: user.id, role: user.role };

  let allowed = isStaff(actor);

  if (!allowed) {
    if ("userId" in parsed) {
      allowed = parsed.userId === user.id; // own documents only (kyc / expenses)
    } else {
      const booking = await deps.db.booking.findUnique({
        where: { id: parsed.bookingId },
        select: { customerId: true, driverId: true },
      });
      if (booking) {
        if (parsed.root === "payments") allowed = booking.customerId === user.id;
        if (parsed.root === "handovers") allowed = booking.customerId === user.id || booking.driverId === user.id;
      }
    }
  }
  if (!allowed) throw Errors.notFound("File not found"); // 404, not 403: don't confirm the key exists

  if (parsed.root === "kyc" && parsed.userId !== user.id) {
    await writeAudit(deps.db, {
      actor,
      action: "KYC_DOCUMENT_ACCESSED",
      entityType: "customer_profile",
      entityId: parsed.userId,
      newValues: { file: parsed.file },
      ip,
    });
  }

  const url = await deps.storage.presignDownload(key, { expiresSec: DOWNLOAD_URL_TTL_SEC });
  return { url, expiresInSec: DOWNLOAD_URL_TTL_SEC };
}

/** Customers may touch only their own bookings; admin/owner any; drivers only bookings assigned to them. */
export async function assertBookingAccess(db: Db, user: AuthUser, bookingId: string) {
  const booking = await db.booking.findUnique({ where: { id: bookingId }, select: { customerId: true, driverId: true } });
  if (!booking) throw Errors.notFound("Booking not found");
  const ok =
    user.role === "ADMIN" ||
    user.role === "OWNER" ||
    (user.role === "CUSTOMER" && booking.customerId === user.id) ||
    (user.role === "DRIVER" && booking.driverId === user.id);
  if (!ok) throw Errors.notFound("Booking not found");
  return booking;
}
