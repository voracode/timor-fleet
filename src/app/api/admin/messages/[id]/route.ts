import { z } from "zod";
import { authed } from "@/server/api";
import { Errors, handle, ok, readJson } from "@/server/http";
import { handleMessageInput, setMessageHandled } from "@/server/services/contact";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/admin/messages/:id — mark a contact message handled or reopen it. Admin / owner. */
export const POST = handle<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw Errors.notFound("Message not found");
  const { c, user, ip } = await authed(req, ["ADMIN", "OWNER"]);
  return ok(await setMessageHandled(c.db, user, id, await readJson(req, handleMessageInput), ip));
});
