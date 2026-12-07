/** Public "Contact us" messages: visitors submit them, staff read them and mark them handled. */
import { z } from "zod";
import { isStaff } from "../actor";
import { writeAudit } from "../audit";
import { toActor, type AuthUser } from "../auth/session";
import type { Db } from "../db";
import { Errors } from "../http";

/** Empty strings from an untouched form field become `undefined`. */
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

export const contactInput = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  phone: optional(32),
  subject: optional(160),
  message: z.string().trim().min(10).max(2000),
  locale: z.enum(["en", "tet", "pt", "id"]).default("en"),
  /** Honeypot: hidden from people, filled in by simple bots. A non-empty value is silently dropped. */
  website: z.string().max(200).optional(),
});
export type ContactInput = z.infer<typeof contactInput>;

/**
 * Store a message. Returns `{ stored: false }` for honeypot hits — the caller still answers 201, so a bot learns nothing.
 */
export async function submitContactMessage(db: Db, input: ContactInput, ip?: string | null): Promise<{ stored: boolean }> {
  if (input.website) return { stored: false };
  await db.contactMessage.create({
    data: {
      name: input.name,
      email: input.email,
      phone: input.phone ?? null,
      subject: input.subject ?? null,
      message: input.message,
      locale: input.locale,
      ipAddress: ip ?? null,
    },
  });
  return { stored: true };
}

// ───────────────────────── back office ─────────────────────────

export type MessageFilter = "open" | "handled" | "all";

export async function listContactMessages(db: Db, filter: MessageFilter, take = 100) {
  return db.contactMessage.findMany({
    where: filter === "all" ? {} : { handledAt: filter === "open" ? null : { not: null } },
    orderBy: { createdAt: filter === "handled" ? "desc" : "asc" },
    take,
  });
}

export async function countOpenContactMessages(db: Db): Promise<number> {
  return db.contactMessage.count({ where: { handledAt: null } });
}

export const handleMessageInput = z.object({ handled: z.boolean() });

/** Mark a message handled (or reopen it). Audited with the staff member who did it. */
export async function setMessageHandled(db: Db, staff: AuthUser, id: string, input: z.infer<typeof handleMessageInput>, ip?: string | null) {
  if (!isStaff(toActor(staff))) throw Errors.forbidden();
  return db.$transaction(async (tx) => {
    const before = await tx.contactMessage.findUnique({ where: { id }, select: { handledAt: true } });
    if (!before) throw Errors.notFound("Message not found");
    const handledAt = input.handled ? (before.handledAt ?? new Date()) : null;
    await tx.contactMessage.update({ where: { id }, data: { handledAt } });
    await writeAudit(tx, {
      actor: toActor(staff),
      action: input.handled ? "CONTACT_MESSAGE_HANDLED" : "CONTACT_MESSAGE_REOPENED",
      entityType: "contact_message",
      entityId: id,
      oldValues: { handled: before.handledAt !== null },
      newValues: { handled: input.handled },
      ip,
    });
    return { id, handled: input.handled };
  });
}
