import type { Role } from "@/generated/prisma/client";

/** Who is performing an action: a signed-in user, or the system (webhook, cron). */
export type Actor = { kind: "user"; id: string; role: Role } | { kind: "system"; source: string };

export const systemActor = (source: string): Actor => ({ kind: "system", source });

export const isStaff = (actor: Actor): boolean =>
  actor.kind === "user" && (actor.role === "ADMIN" || actor.role === "OWNER");

export const actorUserId = (actor: Actor): string | null => (actor.kind === "user" ? actor.id : null);
