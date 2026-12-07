import { z } from "zod";
import { writeAudit } from "../audit";
import { hashIdNumber } from "../auth/nik";
import type { AuthUser } from "../auth/session";
import type { Db } from "../db";
import { Errors } from "../http";
import { parseObjectKey } from "../storage/keys";
import type { ObjectStorage } from "../storage/s3";
import { systemActor } from "../actor";
import { findBlacklistMatch } from "./blacklist";
import { assertUploaded } from "./uploads";

export const kycInput = z.object({
  /** National ID (KTP) or passport number. Only an HMAC of it is stored. */
  idNumber: z.string().min(5).max(40),
  ktpObjectKey: z.string().min(1).max(255),
  simObjectKey: z.string().min(1).max(255),
});
export type KycInput = z.infer<typeof kycInput>;

/**
 * Attach the uploaded ID + driver's licence to the customer's profile.
 * - Keys must be ones we issued for THIS user (kyc/<yyyy>/<mm>/<userId>/id-… and license-…).
 * - Both objects must exist in storage with an acceptable size/type.
 * - The profile is (re)set to unverified: an admin reviews the documents before check-out.
 * - A match against the blacklist (same ID number or phone) flags the profile and writes an audit alert.
 */
export async function submitKyc(
  deps: { db: Db; storage: ObjectStorage; nikHashPepper: string },
  user: AuthUser,
  input: KycInput,
  ip?: string | null,
) {
  const id = parseObjectKey(input.ktpObjectKey);
  const lic = parseObjectKey(input.simObjectKey);
  if (!id || id.root !== "kyc" || id.file !== "id" || id.userId !== user.id) throw Errors.badRequest("Invalid ID document key");
  if (!lic || lic.root !== "kyc" || lic.file !== "license" || lic.userId !== user.id) throw Errors.badRequest("Invalid licence document key");

  await assertUploaded(deps.storage, input.ktpObjectKey, "KYC_ID");
  await assertUploaded(deps.storage, input.simObjectKey, "KYC_LICENSE");

  let nikHash: string;
  try {
    nikHash = hashIdNumber(input.idNumber, deps.nikHashPepper);
  } catch {
    throw Errors.unprocessable("INVALID_ID_NUMBER", "The ID number looks invalid");
  }

  const phone = (await deps.db.user.findUnique({ where: { id: user.id }, select: { phone: true } }))?.phone;

  return deps.db.$transaction(async (tx) => {
    const match = await findBlacklistMatch(tx, { userId: user.id, nikHash, phone });
    const flagged = Boolean(match);

    const profile = await tx.customerProfile.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        nikHash,
        ktpObjectKey: input.ktpObjectKey,
        simObjectKey: input.simObjectKey,
        isVerified: false,
        isBlacklisted: flagged,
        blacklistReason: match?.blacklistReason ?? null,
      },
      update: {
        nikHash,
        ktpObjectKey: input.ktpObjectKey,
        simObjectKey: input.simObjectKey,
        isVerified: false,
        ...(flagged ? { isBlacklisted: true, blacklistReason: match?.blacklistReason ?? null } : {}),
      },
      select: { userId: true, isVerified: true },
    });

    if (flagged) {
      await writeAudit(tx, {
        actor: systemActor("kyc-submit"),
        action: "BLACKLIST_MATCH",
        entityType: "user",
        entityId: user.id,
        newValues: { context: "kyc_submit", matchedProfile: match?.userId ?? null },
        ip,
      });
    }
    // Deliberately neutral: the customer is never told they matched the blacklist.
    return { submitted: true, isVerified: profile.isVerified };
  });
}
