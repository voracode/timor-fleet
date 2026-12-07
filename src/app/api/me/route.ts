import { authed } from "@/server/api";
import { handle, ok } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/me — the signed-in user and their KYC status. */
export const GET = handle(async (req) => {
  const { c, user } = await authed(req);
  const profile = await c.db.customerProfile.findUnique({
    where: { userId: user.id },
    select: { isVerified: true, ktpObjectKey: true, simObjectKey: true },
  });
  return ok(
    {
      user,
      kyc: { submitted: Boolean(profile?.ktpObjectKey && profile.simObjectKey), isVerified: profile?.isVerified ?? false },
    },
    { headers: { "cache-control": "no-store" } },
  );
});
