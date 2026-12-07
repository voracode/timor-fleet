"use client";

import { api, putToStorage } from "./api-client";

export type UploadPurpose = "KYC_ID" | "KYC_LICENSE" | "PAYMENT_PROOF" | "EXPENSE_RECEIPT" | "HANDOVER_PHOTO" | "SIGNATURE";

/** presign → PUT to private storage → returns the object key to hand to the endpoint that uses it. */
export async function uploadViaPresign(opts: { purpose: UploadPurpose; blob: Blob; bookingId?: string }): Promise<string> {
  const slot = await api<{ key: string; url: string; method: string; headers: Record<string, string> }>("/api/uploads/presign", {
    body: { purpose: opts.purpose, contentType: opts.blob.type, size: opts.blob.size, ...(opts.bookingId ? { bookingId: opts.bookingId } : {}) },
  });
  await putToStorage(slot, opts.blob);
  return slot.key;
}
