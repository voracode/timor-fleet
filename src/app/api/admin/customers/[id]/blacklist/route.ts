import { z } from "zod";
import { authed } from "@/server/api";
import { Errors, handle, ok, readJson } from "@/server/http";
import { blacklistInput, setBlacklist } from "@/server/services/staff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/admin/customers/:id/blacklist — flag or clear a problematic renter (reason required). Admin / owner. */
export const POST = handle<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw Errors.notFound("Customer not found");
  const { c, user, ip } = await authed(req, ["ADMIN", "OWNER"]);
  return ok(await setBlacklist(c.db, user, id, await readJson(req, blacklistInput), ip));
});
