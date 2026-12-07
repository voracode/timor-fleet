import type { Prisma } from "@/generated/prisma/client";
import { actorUserId, type Actor } from "./actor";
import type { DbClient } from "./db";

export type AuditEntry = {
  actor: Actor;
  /** e.g. BOOKING_STATUS_CHANGED, BOOKING_CANCELLED, PAYMENT_VERIFIED, KYC_DOCUMENT_ACCESSED */
  action: string;
  entityType: string;
  entityId: string;
  oldValues?: Prisma.InputJsonValue;
  newValues?: Prisma.InputJsonValue;
  ip?: string | null;
};

/**
 * Append an audit record. Pass the transaction client so the audit row commits or rolls back
 * together with the change it describes. System actors are recorded with actor_id NULL and the
 * source inside new_values._actor.
 */
export async function writeAudit(db: DbClient, e: AuditEntry): Promise<void> {
  const newValues =
    e.actor.kind === "system"
      ? { ...((e.newValues as Record<string, unknown> | undefined) ?? {}), _actor: `system:${e.actor.source}` }
      : e.newValues;

  await db.auditLog.create({
    data: {
      actorId: actorUserId(e.actor),
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId,
      oldValues: e.oldValues,
      newValues: newValues as Prisma.InputJsonValue | undefined,
      ipAddress: e.ip ?? null,
    },
  });
}
