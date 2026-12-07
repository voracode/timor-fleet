import { NextResponse } from "next/server";
import { getContainer } from "@/server/container";
import { ApiError, handle } from "@/server/http";
import { processStripeEvent } from "@/server/payments/stripe-webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/payments/webhook/stripe
 *  - Authenticated ONLY by Stripe's signature over the RAW body (no cookies, no CSRF check).
 *  - Must read the body as text: re-serialising parsed JSON would break the signature.
 *  - Returns 2xx for anything verified (even events we ignore or have already processed) so Stripe stops
 *    retrying; returns 400 only for a bad signature; 5xx makes Stripe retry later (safe: processing is idempotent).
 */
export const POST = handle(async (req) => {
  const c = getContainer();
  if (!c.stripe) throw new ApiError(503, "PAYMENTS_UNAVAILABLE", "Card payments are not configured");

  const signature = req.headers.get("stripe-signature");
  if (!signature) throw new ApiError(400, "MISSING_SIGNATURE", "Missing Stripe-Signature header");
  const raw = await req.text();

  let event;
  try {
    event = c.stripe.constructEvent(raw, signature);
  } catch {
    throw new ApiError(400, "INVALID_SIGNATURE", "Webhook signature verification failed");
  }

  const outcome = await processStripeEvent({ db: c.db, kv: c.kv }, event);
  return NextResponse.json({ received: true, ...outcome });
});
