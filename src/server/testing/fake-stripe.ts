import Stripe from "stripe";
import type { StripeGateway } from "../payments/gateway";

export const TEST_WEBHOOK_SECRET = "whsec_test_secret_for_unit_tests_only";

/**
 * Stripe stand-in for tests. PaymentIntent creation is faked (no network) but is idempotent on the
 * idempotency key just like Stripe; webhook signature verification and signing use Stripe's REAL
 * implementation, so signature handling is genuinely exercised.
 */
export class FakeStripeGateway implements StripeGateway {
  private stripe = new Stripe("sk_test_dummy_key_not_used_for_network");
  private byKey = new Map<string, { id: string; clientSecret: string }>();
  calls: Array<{ amountCents: number; idempotencyKey: string; paymentId: string }> = [];
  private n = 0;

  async createPaymentIntent(p: { amountCents: number; bookingId: string; bookingCode: string; paymentId: string; idempotencyKey: string }) {
    this.calls.push({ amountCents: p.amountCents, idempotencyKey: p.idempotencyKey, paymentId: p.paymentId });
    const existing = this.byKey.get(p.idempotencyKey);
    if (existing) return existing;
    const pi = { id: `pi_test_${++this.n}`, clientSecret: `pi_test_${this.n}_secret_x` };
    this.byKey.set(p.idempotencyKey, pi);
    return pi;
  }

  constructEvent(rawBody: string, signatureHeader: string) {
    return this.stripe.webhooks.constructEvent(rawBody, signatureHeader, TEST_WEBHOOK_SECRET);
  }

  /** Build a correctly signed webhook delivery for an event payload. */
  sign(event: Record<string, unknown>, timestamp = Math.floor(Date.now() / 1000)) {
    const raw = JSON.stringify(event);
    const signature = this.stripe.webhooks.generateTestHeaderString({ payload: raw, secret: TEST_WEBHOOK_SECRET, timestamp });
    return { raw, signature };
  }
}

let evtCounter = 0;

export function paymentIntentSucceeded(p: { intentId: string; amountCents: number; paymentId?: string; currency?: string; eventId?: string }) {
  return {
    id: p.eventId ?? `evt_test_${++evtCounter}`,
    object: "event",
    type: "payment_intent.succeeded",
    data: {
      object: {
        id: p.intentId,
        object: "payment_intent",
        amount: p.amountCents,
        amount_received: p.amountCents,
        currency: p.currency ?? "usd",
        status: "succeeded",
        metadata: p.paymentId ? { paymentId: p.paymentId } : {},
      },
    },
  };
}

export function paymentIntentFailed(p: { intentId: string; amountCents: number }) {
  return {
    id: `evt_test_${++evtCounter}`,
    object: "event",
    type: "payment_intent.payment_failed",
    data: { object: { id: p.intentId, object: "payment_intent", amount: p.amountCents, amount_received: 0, currency: "usd", status: "requires_payment_method", metadata: {} } },
  };
}

export function refundCreated(p: { refundId: string; intentId: string; amountCents: number; status?: string }) {
  return {
    id: `evt_test_${++evtCounter}`,
    object: "event",
    type: "refund.created",
    data: { object: { id: p.refundId, object: "refund", amount: p.amountCents, currency: "usd", status: p.status ?? "succeeded", payment_intent: p.intentId } },
  };
}
