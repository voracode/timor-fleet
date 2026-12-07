import { z } from "zod";
import { authed } from "@/server/api";
import { Errors, handle, ok, readJson } from "@/server/http";
import { kycReviewInput, reviewKyc } from "@/server/services/staff";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/admin/customers/:id/kyc — approve or reject a customer's ID + driver's licence. Admin / owner. */
export const POST = handle<{ id: string }>(async (req, { params }) => {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) throw Errors.notFound("Customer not found");
  const { c, user, ip } = await authed(req, ["ADMIN", "OWNER"]);
  return ok(await reviewKyc(c.db, user, id, await readJson(req, kycReviewInput), ip));
});
