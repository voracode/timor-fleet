/**
 * Idempotent Stripe webhook processing.
 *
 * Stripe delivers events AT LEAST once, possibly out of order and concurrently. Safety comes from the
 * database, not from remembering event ids:
 *   - payments.gateway_ref (UNIQUE)        → one row per PaymentIntent / refund, whatever the delivery count
 *   - payments.idempotency_key (UNIQUE)    → refund rows use `stripe-refund:<id>`
 *   - status-conditional UPDATE (CAS)      → only the first delivery flips PENDING → PAID and triggers side effects
 * so processing the same event 1× or 10×, in parallel or sequentially, yields the same final state.
 */
import type Stripe from "stripe";
import { toCents } from "@/lib/money";
import { systemActor } from "../actor";
import { writeAudit } from "../audit";
import { isUniqueViolation, type Db } from "../db";
import type { KeyValueStore } from "../kv";
import { releaseHoldAfterCommit } from "../services/booking-state";
import { confirmIfPaid } from "../services/payments";

export type WebhookOutcome = { handled: boolean; duplicate: boolean; detail: string };

const actor = systemActor("stripe-webhook");

export async function processStripeEvent(deps: { db: Db; kv?: KeyValueStore }, event: Stripe.Event, now: Date = new Date()): Promise<WebhookOutcome> {
  switch (event.type) {
    case "payment_intent.succeeded":
      return onPaymentSucceeded(deps, event.data.object as Stripe.PaymentIntent, now);
    case "payment_intent.payment_failed":
    case "payment_intent.canceled":
      return onPaymentFailed(deps, event.data.object as Stripe.PaymentIntent);
    case "refund.created":
    case "refund.updated":
      return onRefund(deps, event.data.object as unknown as StripeRefundLike);
    default:
      return { handled: false, duplicate: false, detail: `ignored ${event.type}` };
  }
}

async function findPaymentForIntent(db: Db, pi: Stripe.PaymentIntent) {
  const byRef = await db.payment.findUnique({ where: { gatewayRef: pi.id } });
  if (byRef) return byRef;
  // Crash between creating the intent and saving its id: fall back to the id we put in metadata.
  const paymentId = pi.metadata?.paymentId;
  if (!paymentId) return null;
  const byMeta = await db.payment.findUnique({ where: { id: paymentId } });
  if (byMeta && !byMeta.gatewayRef) {
    await db.payment.update({ where: { id: byMeta.id }, data: { gatewayRef: pi.id } }).catch(() => undefined);
  }
  return byMeta;
}

async function onPaymentSucceeded(deps: { db: Db; kv?: KeyValueStore }, pi: Stripe.PaymentIntent, now: Date): Promise<WebhookOutcome> {
  const payment = await findPaymentForIntent(deps.db, pi);
  if (!payment) return { handled: false, duplicate: false, detail: "no matching payment (ignored)" };

  // Never trust the event blindly: amount and currency must match what WE asked for.
  const expected = toCents(payment.amount.toString());
  if (pi.currency !== "usd" || pi.amount_received !== expected) {
    await deps.db.$transaction(async (tx) => {
      await tx.payment.updateMany({ where: { id: payment.id, status: { in: ["PENDING", "FAILED"] } }, data: { status: "FAILED" } });
      await writeAudit(tx, {
        actor,
        action: "PAYMENT_AMOUNT_MISMATCH",
        entityType: "payment",
        entityId: payment.id,
        newValues: { expectedCents: expected, receivedCents: pi.amount_received, currency: pi.currency, intent: pi.id },
      });
    });
    return { handled: true, duplicate: false, detail: "amount mismatch — flagged, booking not confirmed" };
  }

  const outcome = await deps.db.$transaction(async (tx) => {
    // PENDING normally; FAILED is possible if the hold sweeper gave up on this attempt just before money arrived.
    const res = await tx.payment.updateMany({
      where: { id: payment.id, status: { in: ["PENDING", "PENDING_VERIFICATION", "FAILED"] } },
      data: { status: "PAID", paidAt: now },
    });
    if (res.count === 0) return { duplicate: true, bookingId: payment.bookingId, confirmed: false };

    await writeAudit(tx, {
      actor,
      action: "PAYMENT_RECEIVED",
      entityType: "payment",
      entityId: payment.id,
      newValues: { bookingId: payment.bookingId, amount: payment.amount.toString(), type: payment.type, intent: pi.id },
    });

    const confirmed = payment.type === "FULL_PAYMENT" ? await confirmIfPaid(tx, payment.bookingId, actor, null, now) : null;
    return { duplicate: false, bookingId: payment.bookingId, confirmed: Boolean(confirmed) };
  });

  if (outcome.confirmed) await releaseHoldAfterCommit(deps.kv, outcome.bookingId, "CONFIRMED");
  return {
    handled: true,
    duplicate: outcome.duplicate,
    detail: outcome.duplicate ? "already processed" : outcome.confirmed ? "paid; booking confirmed" : "paid",
  };
}

async function onPaymentFailed(deps: { db: Db }, pi: Stripe.PaymentIntent): Promise<WebhookOutcome> {
  const payment = await findPaymentForIntent(deps.db, pi);
  if (!payment) return { handled: false, duplicate: false, detail: "no matching payment (ignored)" };
  // Only an unpaid attempt can fail; never downgrade a PAID payment because of a late/stale event.
  const res = await deps.db.payment.updateMany({ where: { id: payment.id, status: "PENDING" }, data: { status: "FAILED" } });
  return { handled: true, duplicate: res.count === 0, detail: res.count ? "marked failed" : "no change" };
}

type StripeRefundLike = {
  id: string;
  amount: number;
  currency: string;
  status: string | null;
  payment_intent: string | { id: string } | null;
};

async function onRefund(deps: { db: Db }, refund: StripeRefundLike): Promise<WebhookOutcome> {
  const intentId = typeof refund.payment_intent === "string" ? refund.payment_intent : refund.payment_intent?.id;
  if (!intentId) return { handled: false, duplicate: false, detail: "refund without payment intent (ignored)" };
  const original = await deps.db.payment.findUnique({ where: { gatewayRef: intentId } });
  if (!original) return { handled: false, duplicate: false, detail: "no matching payment (ignored)" };

  const status = refund.status === "succeeded" ? "PAID" : refund.status === "failed" || refund.status === "canceled" ? "FAILED" : "PENDING";
  try {
    await deps.db.payment.create({
      data: {
        bookingId: original.bookingId,
        idempotencyKey: `stripe-refund:${refund.id}`,
        gatewayRef: refund.id,
        currency: "USD",
        type: "REFUND",
        method: "STRIPE",
        amount: (refund.amount / 100).toFixed(2),
        status,
        paidAt: status === "PAID" ? new Date() : null,
      },
    });
    return { handled: true, duplicate: false, detail: `refund recorded (${status})` };
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    // Duplicate delivery, or a status update (pending → succeeded). Move forward only.
    const res = await deps.db.payment.updateMany({
      where: { gatewayRef: refund.id, status: "PENDING" },
      data: { status, paidAt: status === "PAID" ? new Date() : null },
    });
    return { handled: true, duplicate: res.count === 0, detail: res.count ? `refund updated (${status})` : "already processed" };
  }
}
