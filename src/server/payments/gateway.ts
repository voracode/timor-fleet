/**
 * Thin seam over Stripe so the payment logic can be tested without network access and the SDK can be
 * swapped/upgraded in one place.
 */
import Stripe from "stripe";
import type { AppConfig } from "../config";

export interface StripeGateway {
  /**
   * Create (or, for the same idempotencyKey, replay) a USD PaymentIntent. Stripe guarantees that two calls
   * with the same idempotency key return the same intent, so a retry can never charge twice.
   */
  createPaymentIntent(p: {
    amountCents: number;
    bookingId: string;
    bookingCode: string;
    paymentId: string;
    idempotencyKey: string;
  }): Promise<{ id: string; clientSecret: string }>;
  /** Verify the `Stripe-Signature` header against the RAW request body and parse the event. Throws if forged/stale. */
  constructEvent(rawBody: string, signatureHeader: string): Stripe.Event;
}

export class StripeSdkGateway implements StripeGateway {
  private stripe: Stripe;
  private webhookSecret: string;

  constructor(cfg: NonNullable<AppConfig["stripe"]>) {
    this.stripe = new Stripe(cfg.secretKey);
    this.webhookSecret = cfg.webhookSecret;
  }

  async createPaymentIntent(p: {
    amountCents: number;
    bookingId: string;
    bookingCode: string;
    paymentId: string;
    idempotencyKey: string;
  }) {
    const pi = await this.stripe.paymentIntents.create(
      {
        amount: p.amountCents,
        currency: "usd",
        automatic_payment_methods: { enabled: true },
        description: `Timor Fleet booking ${p.bookingCode}`,
        metadata: { bookingId: p.bookingId, bookingCode: p.bookingCode, paymentId: p.paymentId },
      },
      { idempotencyKey: p.idempotencyKey },
    );
    if (!pi.client_secret) throw new Error("Stripe returned no client_secret");
    return { id: pi.id, clientSecret: pi.client_secret };
  }

  constructEvent(rawBody: string, signatureHeader: string) {
    return this.stripe.webhooks.constructEvent(rawBody, signatureHeader, this.webhookSecret);
  }
}
