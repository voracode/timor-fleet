/**
 * Object keys for private storage. Keys are ALWAYS generated here, never accepted from the client:
 * a client can only ask for "an upload slot for purpose X", and later hand back the key we issued
 * (which we re-validate). The path encodes the owner so access checks need no extra lookup, and the
 * year/month (in Asia/Dili) keeps listings and lifecycle rules manageable, e.g. `kyc/2026/12/<userId>/id-<uuid>.webp`.
 */
import { randomUUID } from "node:crypto";
import { formatDili } from "@/lib/datetime/dili";
import type { Role } from "@/generated/prisma/client";

export const UPLOAD_PURPOSES = [
  "KYC_ID",
  "KYC_LICENSE",
  "PAYMENT_PROOF",
  "EXPENSE_RECEIPT",
  "HANDOVER_PHOTO",
  "SIGNATURE",
] as const;
export type UploadPurpose = (typeof UPLOAD_PURPOSES)[number];

const IMAGE_TYPES = ["image/webp", "image/jpeg", "image/png"] as const;

export type PurposePolicy = {
  /** Roles allowed to request an upload slot. */
  roles: readonly Role[];
  contentTypes: readonly string[];
  maxBytes: number;
  /** Needs a bookingId (ownership is checked by the caller). */
  needsBooking: boolean;
  /** Key prefix, relative segments are filled by buildObjectKey. */
  root: "kyc" | "payments" | "expenses" | "handovers";
};

export const PURPOSE_POLICIES: Record<UploadPurpose, PurposePolicy> = {
  KYC_ID: { roles: ["CUSTOMER"], contentTypes: IMAGE_TYPES, maxBytes: 3 * 1024 * 1024, needsBooking: false, root: "kyc" },
  KYC_LICENSE: { roles: ["CUSTOMER"], contentTypes: IMAGE_TYPES, maxBytes: 3 * 1024 * 1024, needsBooking: false, root: "kyc" },
  PAYMENT_PROOF: {
    roles: ["CUSTOMER", "ADMIN", "OWNER"],
    contentTypes: [...IMAGE_TYPES, "application/pdf"],
    maxBytes: 5 * 1024 * 1024,
    needsBooking: true,
    root: "payments",
  },
  EXPENSE_RECEIPT: {
    roles: ["DRIVER", "ADMIN", "OWNER"],
    contentTypes: IMAGE_TYPES,
    maxBytes: 5 * 1024 * 1024,
    needsBooking: false,
    root: "expenses",
  },
  HANDOVER_PHOTO: {
    roles: ["DRIVER", "ADMIN", "OWNER"],
    contentTypes: IMAGE_TYPES,
    maxBytes: 5 * 1024 * 1024,
    needsBooking: true,
    root: "handovers",
  },
  SIGNATURE: {
    roles: ["DRIVER", "ADMIN", "OWNER"],
    contentTypes: ["image/png"],
    maxBytes: 1024 * 1024,
    needsBooking: true,
    root: "handovers",
  },
};

const EXT: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
};

const FILE_PREFIX: Record<UploadPurpose, string> = {
  KYC_ID: "id",
  KYC_LICENSE: "license",
  PAYMENT_PROOF: "proof",
  EXPENSE_RECEIPT: "receipt",
  HANDOVER_PHOTO: "photo",
  SIGNATURE: "signature",
};

export function buildObjectKey(
  purpose: UploadPurpose,
  p: { userId: string; bookingId?: string; contentType: string; now?: Date; id?: string },
): string {
  const policy = PURPOSE_POLICIES[purpose];
  const ext = EXT[p.contentType];
  if (!ext || !policy.contentTypes.includes(p.contentType)) throw new RangeError(`Content type not allowed for ${purpose}`);
  if (policy.needsBooking && !p.bookingId) throw new RangeError(`${purpose} requires a bookingId`);

  const when = formatDili(p.now ?? new Date(), "yyyy/MM");
  const file = `${FILE_PREFIX[purpose]}-${p.id ?? randomUUID()}.${ext}`;

  switch (policy.root) {
    case "kyc":
      return `kyc/${when}/${p.userId}/${file}`;
    case "payments":
      return `payments/${when}/${p.bookingId}/${file}`;
    case "handovers":
      return `handovers/${when}/${p.bookingId}/${file}`;
    case "expenses":
      return `expenses/${when}/${p.userId}/${file}`;
  }
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const KEY_RE = new RegExp(
  `^(kyc|expenses)/(\\d{4}/\\d{2})/(${UUID})/(id|license|receipt)-${UUID}\\.(webp|jpg|png)$|` +
    `^(payments|handovers)/(\\d{4}/\\d{2})/(${UUID})/(proof|photo|signature)-${UUID}\\.(webp|jpg|png|pdf)$`,
);

export type ParsedKey =
  | { root: "kyc" | "expenses"; userId: string; file: "id" | "license" | "receipt" }
  | { root: "payments" | "handovers"; bookingId: string; file: "proof" | "photo" | "signature" };

/** Parse and strictly validate a key we issued. Returns null for anything else (path tricks, other layouts). */
export function parseObjectKey(key: string): ParsedKey | null {
  const m = KEY_RE.exec(key);
  if (!m) return null;
  if (m[1]) return { root: m[1] as "kyc" | "expenses", userId: m[3]!, file: m[4] as "id" | "license" | "receipt" };
  return { root: m[6] as "payments" | "handovers", bookingId: m[8]!, file: m[9] as "proof" | "photo" | "signature" };
}
