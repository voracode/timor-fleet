import Stripe from "stripe";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { addMinutes } from "date-fns";
import { ApiError } from "../http";
import { MemoryKeyValueStore } from "../kv";
import { processStripeEvent } from "../payments/stripe-webhook";
import { buildObjectKey } from "../storage/keys";
import { FakeObjectStorage } from "../storage/s3";
import { FakeStripeGateway, TEST_WEBHOOK_SECRET, paymentIntentFailed, paymentIntentSucceeded, refundCreated } from "../testing/fake-stripe";
import { NOW, asAuthUser, auditActions, createCustomerWithKyc, createUser, createVehicle, insertBooking } from "../testing/factories";
import { startTestDatabase, type TestDatabase } from "../testing/test-db";
import { expireStaleHolds, holdKey } from "./holds";
import { createPayment, submitBankProof, verifyPayment } from "./payments";

let t: TestDatabase;
let kv: MemoryKeyValueStore;
let storage: FakeObjectStorage;
let stripe: FakeStripeGateway;

beforeAll(async () => {
  t = await startTestDatabase();
}, 120_000);
afterAll(async () => {
  await t?.stop();
});
beforeEach(async () => {
  await t.reset();
  kv = new MemoryKeyValueStore();
  storage = new FakeObjectStorage();
  stripe = new FakeStripeGateway();
});

const deps = () => ({ db: t.db, kv, storage, stripe });
const fail = async (p: Promise<unknown>) => (await p.then(() => null, (e: unknown) => e)) as ApiError;
const auth = asAuthUser;

async function pendingBooking(total = "80.00") {
  const customer = await createCustomerWithKyc(t.db, storage);
  const admin = await createUser(t.db, { role: "ADMIN" });
  const vehicle = await createVehicle(t.db);
  const booking = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, total });
  await kv.set(holdKey(booking.id), "1", 900);
  return { customer, admin, vehicle, booking };
}

describe("createPayment", () => {
  it("Stripe: computes the amount server-side, returns a client secret and is idempotent", async () => {
    const { customer, booking } = await pendingBooking("80.00");

    const first = await createPayment(deps(), auth(customer), booking.id, { method: "STRIPE", type: "FULL_PAYMENT" }, { now: NOW });
    expect(first).toMatchObject({ amount: "80", currency: "USD", status: "PENDING", method: "STRIPE" });
    expect(first.stripe?.clientSecret).toMatch(/^pi_test_/);
    expect(stripe.calls[0]).toMatchObject({ amountCents: 8000 });

    const again = await createPayment(deps(), auth(customer), booking.id, { method: "STRIPE", type: "FULL_PAYMENT" }, { now: NOW });
    expect(again.paymentId).toBe(first.paymentId);
    expect(again.stripe?.clientSecret).toBe(first.stripe?.clientSecret);
    expect(new Set(stripe.calls.map((c) => c.idempotencyKey)).size).toBe(1); // same key → Stripe won't charge twice

    const rows = await t.db.payment.findMany({ where: { bookingId: booking.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.gatewayRef).toBe("pi_test_1");
  });

  it("Stripe: parallel 'Pay now' clicks still create exactly ONE open payment (partial unique index)", async () => {
    const { customer, booking } = await pendingBooking();
    const results = await Promise.all(
      Array.from({ length: 6 }, () => createPayment(deps(), auth(customer), booking.id, { method: "STRIPE", type: "FULL_PAYMENT" }, { now: NOW })),
    );
    expect(new Set(results.map((r) => r.paymentId)).size).toBe(1);
    expect(await t.db.payment.count({ where: { bookingId: booking.id } })).toBe(1);
    expect(new Set(stripe.calls.map((c) => c.idempotencyKey)).size).toBe(1);
  });

  it("only the owner (or staff) can pay for a booking; cash is staff-only", async () => {
    const { customer, admin, booking } = await pendingBooking();
    const stranger = await createCustomerWithKyc(t.db, storage);
    expect(await fail(createPayment(deps(), auth(stranger), booking.id, { method: "STRIPE", type: "FULL_PAYMENT" }, { now: NOW }))).toMatchObject({ status: 404 });
    expect(await fail(createPayment(deps(), auth(customer), booking.id, { method: "CASH", type: "FULL_PAYMENT" }, { now: NOW }))).toMatchObject({ status: 403 });
    const cash = await createPayment(deps(), auth(admin), booking.id, { method: "CASH", type: "FULL_PAYMENT" }, { now: NOW });
    expect(cash.status).toBe("PAID");
  });

  it("cash recorded by staff confirms the booking and is audited", async () => {
    const { admin, booking } = await pendingBooking();
    await createPayment(deps(), auth(admin), booking.id, { method: "CASH", type: "FULL_PAYMENT" }, { now: NOW });
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("CONFIRMED");
    expect(await auditActions(t.db)).toEqual(expect.arrayContaining(["PAYMENT_CASH_RECORDED", "BOOKING_STATUS_CHANGED"]));
    expect(await kv.get(holdKey(booking.id))).toBeNull();
  });

  it("a deposit is a separate payment and does not confirm the booking", async () => {
    const { admin, booking } = await pendingBooking();
    const dep = await createPayment(deps(), auth(admin), booking.id, { method: "CASH", type: "DEPOSIT" }, { now: NOW });
    expect(dep).toMatchObject({ type: "DEPOSIT", amount: "200", status: "PAID" });
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("PENDING_PAYMENT");
  });

  it("refuses to take money twice for the same thing", async () => {
    const { admin, booking } = await pendingBooking();
    await createPayment(deps(), auth(admin), booking.id, { method: "CASH", type: "DEPOSIT" }, { now: NOW });
    expect(await fail(createPayment(deps(), auth(admin), booking.id, { method: "CASH", type: "DEPOSIT" }, { now: NOW }))).toMatchObject({ code: "ALREADY_PAID" });
  });

  it("refuses payment once the 15-minute hold has run out, and expires the booking", async () => {
    const { customer, booking } = await pendingBooking();
    const late = addMinutes(NOW, 16);
    expect(await fail(createPayment(deps(), auth(customer), booking.id, { method: "STRIPE", type: "FULL_PAYMENT" }, { now: late }))).toMatchObject({ status: 409, code: "BOOKING_EXPIRED" });
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("EXPIRED");
  });

  it("cannot pay for cancelled bookings", async () => {
    const { customer, vehicle } = await pendingBooking();
    const dead = await insertBooking(t.db, { customerId: customer.id, vehicleId: vehicle.id, status: "CANCELLED", start: new Date("2026-12-20T00:00:00Z"), end: new Date("2026-12-22T00:00:00Z") });
    expect(await fail(createPayment(deps(), auth(customer), dead.id, { method: "STRIPE", type: "FULL_PAYMENT" }, { now: NOW }))).toMatchObject({ code: "BOOKING_NOT_PAYABLE" });
  });
});

describe("bank transfer", () => {
  async function withProofSlot() {
    const w = await pendingBooking();
    const pay = await createPayment(deps(), auth(w.customer), w.booking.id, { method: "BANK_TRANSFER", type: "FULL_PAYMENT" }, { now: NOW });
    const key = buildObjectKey("PAYMENT_PROOF", { userId: w.customer.id, bookingId: w.booking.id, contentType: "image/jpeg", now: NOW });
    return { ...w, pay, key };
  }

  it("proof upload → WAITING_VERIFICATION; admin approval → PAID + CONFIRMED", async () => {
    const { customer, admin, booking, pay, key } = await withProofSlot();
    expect(pay.bankTransfer).toMatchObject({ nextStep: "UPLOAD_PROOF" });
    storage.simulateUpload(key, 400_000, "image/jpeg");

    const r = await submitBankProof(deps(), auth(customer), pay.paymentId, key, { now: NOW });
    expect(r).toMatchObject({ status: "PENDING_VERIFICATION", bookingStatus: "WAITING_VERIFICATION" });
    expect(await kv.get(holdKey(booking.id))).toBeNull(); // waiting for a human isn't bound by the checkout hold
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: booking.id } })).lockExpiresAt).toBeNull();

    const v = await verifyPayment(deps(), auth(admin), pay.paymentId, { approve: true }, { now: NOW });
    expect(v).toMatchObject({ status: "PAID", bookingStatus: "CONFIRMED" });
    expect(await auditActions(t.db)).toEqual(expect.arrayContaining(["PAYMENT_VERIFIED", "BOOKING_STATUS_CHANGED"]));
  });

  it("the booking keeps its vehicle blocked while waiting for verification (no one can steal the slot)", async () => {
    const { customer, vehicle, pay, key } = await withProofSlot();
    storage.simulateUpload(key, 1000, "image/jpeg");
    await submitBankProof(deps(), auth(customer), pay.paymentId, key, { now: NOW });
    // Even long after 15 minutes, the sweeper must leave it alone.
    const expired = await expireStaleHolds({ db: t.db, kv }, { now: addMinutes(NOW, 120) });
    expect(expired).toEqual([]);
    void vehicle;
  });

  it("rejection leaves the booking waiting, with the payment REJECTED, and the customer can try again", async () => {
    const { customer, admin, booking, pay, key } = await withProofSlot();
    storage.simulateUpload(key, 1000, "image/jpeg");
    await submitBankProof(deps(), auth(customer), pay.paymentId, key, { now: NOW });

    const v = await verifyPayment(deps(), auth(admin), pay.paymentId, { approve: false, note: "blurry receipt" }, { now: NOW });
    expect(v).toMatchObject({ status: "REJECTED", bookingStatus: null });
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("WAITING_VERIFICATION");

    const retry = await createPayment(deps(), auth(customer), booking.id, { method: "BANK_TRANSFER", type: "FULL_PAYMENT" }, { now: NOW });
    expect(retry.paymentId).not.toBe(pay.paymentId);
  });

  it("validates the receipt: must exist, be the right size/type and belong to THIS booking", async () => {
    const { customer, pay, key, booking } = await withProofSlot();
    expect(await fail(submitBankProof(deps(), auth(customer), pay.paymentId, key, { now: NOW }))).toMatchObject({ code: "UPLOAD_MISSING" });

    storage.simulateUpload(key, 9_000_000, "image/jpeg");
    expect(await fail(submitBankProof(deps(), auth(customer), pay.paymentId, key, { now: NOW }))).toMatchObject({ code: "FILE_TOO_LARGE" });

    const otherBookingKey = buildObjectKey("PAYMENT_PROOF", { userId: customer.id, bookingId: "11111111-1111-4111-8111-111111111111", contentType: "image/jpeg", now: NOW });
    storage.simulateUpload(otherBookingKey, 1000, "image/jpeg");
    expect(await fail(submitBankProof(deps(), auth(customer), pay.paymentId, otherBookingKey, { now: NOW }))).toMatchObject({ status: 400 });

    expect(await fail(submitBankProof(deps(), auth(customer), pay.paymentId, "../../etc/passwd", { now: NOW }))).toMatchObject({ status: 400 });
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("PENDING_PAYMENT");
  });

  it("customers cannot verify their own payment, and a payment is verified only once", async () => {
    const { customer, admin, pay, key } = await withProofSlot();
    storage.simulateUpload(key, 1000, "image/jpeg");
    await submitBankProof(deps(), auth(customer), pay.paymentId, key, { now: NOW });

    expect(await fail(verifyPayment(deps(), auth(customer), pay.paymentId, { approve: true }, { now: NOW }))).toMatchObject({ status: 403 });
    await verifyPayment(deps(), auth(admin), pay.paymentId, { approve: true }, { now: NOW });
    expect(await fail(verifyPayment(deps(), auth(admin), pay.paymentId, { approve: true }, { now: NOW }))).toMatchObject({ code: "NOT_AWAITING_VERIFICATION" });
  });

  it("receipt after the hold expired is refused (the car may already be rebooked)", async () => {
    const { customer, pay, key, booking } = await withProofSlot();
    storage.simulateUpload(key, 1000, "image/jpeg");
    expect(await fail(submitBankProof(deps(), auth(customer), pay.paymentId, key, { now: addMinutes(NOW, 20) }))).toMatchObject({ code: "BOOKING_EXPIRED" });
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("EXPIRED");
  });
});

describe("Stripe webhook (idempotent)", () => {
  async function stripePayment() {
    const w = await pendingBooking("80.00");
    const pay = await createPayment(deps(), auth(w.customer), w.booking.id, { method: "STRIPE", type: "FULL_PAYMENT" }, { now: NOW });
    const intentId = (await t.db.payment.findUniqueOrThrow({ where: { id: pay.paymentId } })).gatewayRef!;
    return { ...w, pay, intentId };
  }
  /** Full delivery path: verify the signature like the route does, then process. */
  const deliver = async (event: Record<string, unknown>, now = NOW) => {
    const { raw, signature } = stripe.sign(event);
    return processStripeEvent({ db: t.db, kv }, stripe.constructEvent(raw, signature), now);
  };

  it("a verified success event marks the payment PAID and confirms the booking", async () => {
    const { booking, intentId, pay } = await stripePayment();
    const out = await deliver(paymentIntentSucceeded({ intentId, amountCents: 8000 }));
    expect(out).toMatchObject({ handled: true, duplicate: false, detail: "paid; booking confirmed" });

    expect((await t.db.payment.findUniqueOrThrow({ where: { id: pay.paymentId } })).status).toBe("PAID");
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("CONFIRMED");
    expect(await kv.get(holdKey(booking.id))).toBeNull();
  });

  it("the same event delivered again and again changes nothing (no duplicate payments, audits or transitions)", async () => {
    const { booking, intentId, pay } = await stripePayment();
    const event = paymentIntentSucceeded({ intentId, amountCents: 8000, eventId: "evt_same" });

    const outcomes = [];
    for (let i = 0; i < 4; i++) outcomes.push(await deliver(event));

    expect(outcomes.map((o) => o.duplicate)).toEqual([false, true, true, true]);
    expect(await t.db.payment.count({ where: { bookingId: booking.id } })).toBe(1);
    const actions = await auditActions(t.db);
    expect(actions.filter((a) => a === "PAYMENT_RECEIVED")).toHaveLength(1);
    expect(actions.filter((a) => a === "BOOKING_STATUS_CHANGED")).toHaveLength(1);
    expect((await t.db.payment.findUniqueOrThrow({ where: { id: pay.paymentId } })).paidAt).not.toBeNull();
  });

  it("parallel deliveries of the same event: exactly one processes it", async () => {
    const { booking, intentId } = await stripePayment();
    const event = paymentIntentSucceeded({ intentId, amountCents: 8000, eventId: "evt_parallel" });
    const outcomes = await Promise.all(Array.from({ length: 6 }, () => deliver(event)));

    expect(outcomes.filter((o) => !o.duplicate)).toHaveLength(1);
    const actions = await auditActions(t.db);
    expect(actions.filter((a) => a === "PAYMENT_RECEIVED")).toHaveLength(1);
    expect(actions.filter((a) => a === "BOOKING_STATUS_CHANGED")).toHaveLength(1);
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("CONFIRMED");
  });

  it("a different event id for the same PaymentIntent is also a no-op", async () => {
    const { intentId } = await stripePayment();
    await deliver(paymentIntentSucceeded({ intentId, amountCents: 8000 }));
    const out = await deliver(paymentIntentSucceeded({ intentId, amountCents: 8000 }));
    expect(out.duplicate).toBe(true);
  });

  it("rejects forged, tampered and stale deliveries before touching the database", async () => {
    const { intentId } = await stripePayment();
    const event = paymentIntentSucceeded({ intentId, amountCents: 8000 });
    const { raw, signature } = stripe.sign(event);

    expect(() => stripe.constructEvent(raw.replace("8000", "1"), signature)).toThrow(); // body changed
    expect(() => stripe.constructEvent(raw, "t=1,v1=deadbeef")).toThrow(); // bad signature
    const wrongSecret = new Stripe("sk_test_x").webhooks.generateTestHeaderString({ payload: raw, secret: "whsec_attacker" });
    expect(() => stripe.constructEvent(raw, wrongSecret)).toThrow();
    const old = stripe.sign(event, Math.floor(Date.now() / 1000) - 3600);
    expect(() => stripe.constructEvent(old.raw, old.signature)).toThrow(/tolerance/i); // replayed old delivery
    void TEST_WEBHOOK_SECRET;

    expect(await t.db.payment.count({ where: { status: "PAID" } })).toBe(0);
  });

  it("does not trust the event's numbers: a wrong amount is flagged and the booking is NOT confirmed", async () => {
    const { booking, intentId, pay } = await stripePayment();
    const out = await deliver(paymentIntentSucceeded({ intentId, amountCents: 100 }));
    expect(out.detail).toMatch(/mismatch/);
    expect((await t.db.payment.findUniqueOrThrow({ where: { id: pay.paymentId } })).status).toBe("FAILED");
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("PENDING_PAYMENT");
    expect(await auditActions(t.db)).toContain("PAYMENT_AMOUNT_MISMATCH");
  });

  it("a wrong currency is flagged too", async () => {
    const { intentId, booking } = await stripePayment();
    const out = await deliver(paymentIntentSucceeded({ intentId, amountCents: 8000, currency: "idr" }));
    expect(out.detail).toMatch(/mismatch/);
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("PENDING_PAYMENT");
  });

  it("money arriving after the hold expired is recorded and flagged for refund — the booking is NOT resurrected", async () => {
    const { booking, intentId, pay } = await stripePayment();
    await expireStaleHolds({ db: t.db, kv }, { now: addMinutes(NOW, 20) }); // sweeper also fails the open attempt
    expect((await t.db.payment.findUniqueOrThrow({ where: { id: pay.paymentId } })).status).toBe("FAILED");

    await deliver(paymentIntentSucceeded({ intentId, amountCents: 8000 }), addMinutes(NOW, 21));

    expect((await t.db.payment.findUniqueOrThrow({ where: { id: pay.paymentId } })).status).toBe("PAID"); // money is real
    expect((await t.db.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("EXPIRED");
    const alert = await t.db.auditLog.findFirstOrThrow({ where: { action: "PAYMENT_ON_INACTIVE_BOOKING" } });
    expect(alert.newValues).toMatchObject({ bookingStatus: "EXPIRED", needsRefund: true });
  });

  it("payment_failed marks an unpaid attempt FAILED but never downgrades a PAID one", async () => {
    const { intentId, pay } = await stripePayment();
    await deliver(paymentIntentFailed({ intentId, amountCents: 8000 }));
    expect((await t.db.payment.findUniqueOrThrow({ where: { id: pay.paymentId } })).status).toBe("FAILED");

    const second = await stripePayment();
    await deliver(paymentIntentSucceeded({ intentId: second.intentId, amountCents: 8000 }));
    await deliver(paymentIntentFailed({ intentId: second.intentId, amountCents: 8000 })); // stale/out-of-order
    expect((await t.db.payment.findUniqueOrThrow({ where: { id: second.pay.paymentId } })).status).toBe("PAID");
  });

  it("finds the payment via metadata if the gateway reference was never saved (crash recovery)", async () => {
    const { pay, intentId } = await stripePayment();
    await t.db.payment.update({ where: { id: pay.paymentId }, data: { gatewayRef: null } });
    const out = await deliver(paymentIntentSucceeded({ intentId, amountCents: 8000, paymentId: pay.paymentId }));
    expect(out.detail).toBe("paid; booking confirmed");
    expect((await t.db.payment.findUniqueOrThrow({ where: { id: pay.paymentId } })).gatewayRef).toBe(intentId);
  });

  it("ignores events for unknown payments and unrelated event types without erroring", async () => {
    expect(await deliver(paymentIntentSucceeded({ intentId: "pi_unknown", amountCents: 100 }))).toMatchObject({ handled: false });
    expect(await deliver({ id: "evt_x", object: "event", type: "customer.created", data: { object: {} } })).toMatchObject({ handled: false });
  });

  it("refund events create one REFUND row however many times they are delivered, and move pending → succeeded", async () => {
    const { intentId, booking } = await stripePayment();
    await deliver(paymentIntentSucceeded({ intentId, amountCents: 8000 }));

    await deliver(refundCreated({ refundId: "re_1", intentId, amountCents: 3000, status: "pending" }));
    await deliver(refundCreated({ refundId: "re_1", intentId, amountCents: 3000, status: "pending" }));
    let refunds = await t.db.payment.findMany({ where: { bookingId: booking.id, type: "REFUND" } });
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({ status: "PENDING", gatewayRef: "re_1" });
    expect(refunds[0]?.amount.toString()).toBe("30");

    await deliver(refundCreated({ refundId: "re_1", intentId, amountCents: 3000, status: "succeeded" }));
    await deliver(refundCreated({ refundId: "re_1", intentId, amountCents: 3000, status: "succeeded" }));
    refunds = await t.db.payment.findMany({ where: { bookingId: booking.id, type: "REFUND" } });
    expect(refunds).toHaveLength(1);
    expect(refunds[0]?.status).toBe("PAID");
  });
});
