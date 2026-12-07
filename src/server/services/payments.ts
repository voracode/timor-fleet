import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Payment, PaymentMethod, PaymentType } from "@/generated/prisma/client";
import { toCents } from "@/lib/money";
import { isStaff, type Actor } from "../actor";
import { writeAudit } from "../audit";
import { toActor, type AuthUser } from "../auth/session";
import { isUniqueViolation, type Db, type DbClient } from "../db";
import { Errors } from "../http";
import { safely, type KeyValueStore } from "../kv";
import type { StripeGateway } from "../payments/gateway";
import { parseObjectKey } from "../storage/keys";
import type { ObjectStorage } from "../storage/s3";
import { expireStaleHolds, holdKey } from "./holds";
import { releaseHoldAfterCommit, transitionBookingTx } from "./booking-state";
import { assertUploaded } from "./uploads";

export const createPaymentInput = z.object({
  method: z.enum(["STRIPE", "BANK_TRANSFER", "CASH"]),
  /** FULL_PAYMENT = the rental charge. DEPOSIT = the refundable security deposit. */
  type: z.enum(["FULL_PAYMENT", "DEPOSIT"]).default("FULL_PAYMENT"),
});
export type CreatePaymentInput = z.infer<typeof createPaymentInput>;

type Deps = { db: Db; kv: KeyValueStore; storage?: ObjectStorage; stripe?: StripeGateway };

export type CreatePaymentResult = {
  paymentId: string;
  type: PaymentType;
  method: PaymentMethod;
  /** Decimal string, e.g. "80". Always computed server-side. */
  amount: string;
  currency: "USD";
  status: Payment["status"];
  /** STRIPE: hand `clientSecret` to Stripe Elements on the client. */
  stripe?: { clientSecret: string };
  /** BANK_TRANSFER: show the booking code as the transfer reference, then collect a receipt upload. */
  bankTransfer?: { reference: string; nextStep: "UPLOAD_PROOF" };
};

const OPEN: Payment["status"][] = ["PENDING", "PENDING_VERIFICATION"];

/**
 * Start a payment for a booking. The amount is ALWAYS computed here from the booking — never taken from the client.
 *  - STRIPE: creates a USD PaymentIntent and returns its client secret for Stripe Elements.
 *  - BANK_TRANSFER: creates a pending record; the customer then uploads the receipt (submitBankProof).
 *  - CASH: staff only; recorded as PAID immediately (and confirms the booking if it covers the rental charge).
 * At most one open attempt exists per (booking, type, method): repeating the call returns the same attempt
 * (and, for Stripe, the same PaymentIntent via its idempotency key), so double clicks never double-charge.
 */
export async function createPayment(
  deps: Deps,
  user: AuthUser,
  bookingId: string,
  input: CreatePaymentInput,
  opts: { ip?: string | null; now?: Date } = {},
): Promise<CreatePaymentResult> {
  const now = opts.now ?? new Date();
  const actor = toActor(user);
  const booking = await deps.db.booking.findUnique({ where: { id: bookingId } });
  if (!booking) throw Errors.notFound("Booking not found");
  const owner = user.role === "CUSTOMER" && booking.customerId === user.id;
  if (!owner && !isStaff(actor)) throw Errors.notFound("Booking not found");
  if (input.method === "CASH" && !isStaff(actor)) throw Errors.forbidden("Cash payments are recorded by staff");

  await assertHoldValid(deps, booking, now);

  const allowedStatuses =
    input.type === "FULL_PAYMENT"
      ? ["PENDING_PAYMENT", "WAITING_VERIFICATION"]
      : ["PENDING_PAYMENT", "WAITING_VERIFICATION", "CONFIRMED", "ONGOING"];
  if (!allowedStatuses.includes(booking.status)) {
    throw Errors.conflict("BOOKING_NOT_PAYABLE", `A ${booking.status} booking cannot accept this payment`);
  }

  const dueCents = toCents((input.type === "FULL_PAYMENT" ? booking.totalAmount : booking.depositAmount).toString());
  if (dueCents <= 0) throw Errors.conflict("NOTHING_TO_PAY", "There is nothing to pay for this item");

  const paid = await deps.db.payment.aggregate({
    where: { bookingId, type: input.type, status: "PAID" },
    _sum: { amount: true },
  });
  if (toCents(paid._sum.amount?.toString() ?? "0") >= dueCents) {
    throw Errors.conflict("ALREADY_PAID", "This item is already paid");
  }

  // Reuse an open attempt (idempotent), else create one.
  let payment = await deps.db.payment.findFirst({
    where: { bookingId, type: input.type, method: input.method, status: { in: OPEN } },
  });
  if (!payment) {
    try {
      payment = await deps.db.payment.create({
        data: {
          bookingId,
          idempotencyKey: `pay:${bookingId}:${input.type}:${input.method}:${randomUUID()}`,
          currency: "USD",
          type: input.type as PaymentType,
          method: input.method as PaymentMethod,
          amount: (dueCents / 100).toFixed(2),
          status: input.method === "CASH" ? "PAID" : "PENDING",
          paidAt: input.method === "CASH" ? now : null,
        },
      });
    } catch (err) {
      // Lost the race against a parallel request: the partial unique index kept us to one open attempt.
      if (!isUniqueViolation(err)) throw err;
      payment = await deps.db.payment.findFirstOrThrow({
        where: { bookingId, type: input.type, method: input.method, status: { in: OPEN } },
      });
    }
  }

  const base = { paymentId: payment.id, type: payment.type, method: payment.method, amount: payment.amount.toString(), currency: "USD" as const };

  if (input.method === "STRIPE") {
    if (!deps.stripe) throw Errors.conflict("PAYMENT_METHOD_UNAVAILABLE", "Card payments are not available right now");
    const pi = await deps.stripe.createPaymentIntent({
      amountCents: dueCents,
      bookingId,
      bookingCode: booking.bookingCode,
      paymentId: payment.id,
      idempotencyKey: payment.idempotencyKey,
    });
    if (payment.gatewayRef !== pi.id) {
      await deps.db.payment.update({ where: { id: payment.id }, data: { gatewayRef: pi.id } });
    }
    return { ...base, status: payment.status, stripe: { clientSecret: pi.clientSecret } };
  }

  if (input.method === "BANK_TRANSFER") {
    return { ...base, status: payment.status, bankTransfer: { reference: booking.bookingCode, nextStep: "UPLOAD_PROOF" as const } };
  }

  // CASH — recorded as PAID by staff; confirm the booking if the rental charge is now covered.
  await deps.db.$transaction(async (tx) => {
    await writeAudit(tx, {
      actor,
      action: "PAYMENT_CASH_RECORDED",
      entityType: "payment",
      entityId: payment.id,
      newValues: { bookingId, type: payment.type, amount: payment.amount.toString() },
      ip: opts.ip,
    });
    if (payment.type === "FULL_PAYMENT") await confirmIfPaid(tx, bookingId, actor, opts.ip);
  });
  await releaseHoldAfterCommit(deps.kv, bookingId, "CONFIRMED");
  return { ...base, status: "PAID" as const };
}

/** Customer attaches the transfer receipt → payment PENDING_VERIFICATION, booking WAITING_VERIFICATION. */
export async function submitBankProof(
  deps: Required<Pick<Deps, "db" | "kv" | "storage">>,
  user: AuthUser,
  paymentId: string,
  proofObjectKey: string,
  opts: { ip?: string | null; now?: Date } = {},
) {
  const now = opts.now ?? new Date();
  const payment = await deps.db.payment.findUnique({ where: { id: paymentId }, include: { booking: true } });
  if (!payment) throw Errors.notFound("Payment not found");
  const actor = toActor(user);
  const owner = user.role === "CUSTOMER" && payment.booking.customerId === user.id;
  if (!owner && !isStaff(actor)) throw Errors.notFound("Payment not found");

  if (payment.method !== "BANK_TRANSFER") throw Errors.conflict("NOT_A_BANK_TRANSFER", "Only bank transfers need a receipt");
  if (payment.status !== "PENDING" && payment.status !== "PENDING_VERIFICATION") {
    throw Errors.conflict("PAYMENT_NOT_OPEN", `A ${payment.status} payment cannot take a receipt`);
  }

  const parsed = parseObjectKey(proofObjectKey);
  if (!parsed || parsed.root !== "payments" || parsed.file !== "proof" || parsed.bookingId !== payment.bookingId) {
    throw Errors.badRequest("Invalid receipt file key");
  }
  await assertUploaded(deps.storage, proofObjectKey, "PAYMENT_PROOF");
  await assertHoldValid(deps, payment.booking, now);

  await deps.db.$transaction(async (tx) => {
    const res = await tx.payment.updateMany({
      where: { id: paymentId, status: { in: OPEN } },
      data: { proofObjectKey, status: "PENDING_VERIFICATION" },
    });
    if (res.count !== 1) throw Errors.conflict("CONCURRENT_MODIFICATION", "The payment changed, please reload");
    // First proof moves the booking to WAITING_VERIFICATION (no-op if it already is).
    await transitionBookingTx(tx, payment.bookingId, "WAITING_VERIFICATION", actor, { ip: opts.ip, now });
  });
  // Waiting for an admin is not bound by the 15-minute checkout hold.
  await safely("hold cleanup", () => deps.kv.del(holdKey(payment.bookingId)), undefined);

  return { paymentId, status: "PENDING_VERIFICATION" as const, bookingStatus: "WAITING_VERIFICATION" as const };
}

export const verifyPaymentInput = z.object({
  approve: z.boolean(),
  note: z.string().max(500).optional(),
});

/** Admin/owner approves or rejects a bank-transfer receipt. Approval confirms the booking when the charge is covered. */
export async function verifyPayment(
  deps: Deps,
  staff: AuthUser,
  paymentId: string,
  input: z.infer<typeof verifyPaymentInput>,
  opts: { ip?: string | null; now?: Date } = {},
) {
  const actor = toActor(staff);
  if (!isStaff(actor)) throw Errors.forbidden();
  const now = opts.now ?? new Date();

  const result = await deps.db.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!payment) throw Errors.notFound("Payment not found");
    if (payment.status !== "PENDING_VERIFICATION") {
      throw Errors.conflict("NOT_AWAITING_VERIFICATION", `A ${payment.status} payment cannot be verified`);
    }

    const next = input.approve ? "PAID" : "REJECTED";
    const res = await tx.payment.updateMany({
      where: { id: paymentId, status: "PENDING_VERIFICATION" },
      data: { status: next, paidAt: input.approve ? now : null },
    });
    if (res.count !== 1) throw Errors.conflict("CONCURRENT_MODIFICATION", "Already handled by someone else");

    await writeAudit(tx, {
      actor,
      action: input.approve ? "PAYMENT_VERIFIED" : "PAYMENT_REJECTED",
      entityType: "payment",
      entityId: paymentId,
      oldValues: { status: "PENDING_VERIFICATION" },
      newValues: { status: next, amount: payment.amount.toString(), ...(input.note ? { note: input.note } : {}) },
      ip: opts.ip,
    });

    let bookingStatus: string | undefined;
    if (input.approve && payment.type === "FULL_PAYMENT") {
      bookingStatus = (await confirmIfPaid(tx, payment.bookingId, actor, opts.ip, now))?.status;
    }
    return { paymentId, status: next, bookingStatus, bookingId: payment.bookingId };
  });

  if (result.bookingStatus === "CONFIRMED") await releaseHoldAfterCommit(deps.kv, result.bookingId, "CONFIRMED");
  return { paymentId: result.paymentId, status: result.status, bookingStatus: result.bookingStatus ?? null };
}

// ───────────────────────── shared helpers ─────────────────────────

/** If PAID rental payments now cover the total, move the booking to CONFIRMED. Returns the booking when confirmed. */
export async function confirmIfPaid(tx: DbClient, bookingId: string, actor: Actor, ip?: string | null, now?: Date) {
  const booking = await tx.booking.findUnique({ where: { id: bookingId } });
  if (!booking) return null;

  if (booking.status === "PENDING_PAYMENT" || booking.status === "WAITING_VERIFICATION") {
    const paid = await tx.payment.aggregate({
      where: { bookingId, status: "PAID", type: "FULL_PAYMENT" },
      _sum: { amount: true },
    });
    if (toCents(paid._sum.amount?.toString() ?? "0") >= toCents(booking.totalAmount.toString())) {
      const r = await transitionBookingTx(tx, bookingId, "CONFIRMED", actor, { ip, now });
      return r.booking;
    }
    return null;
  }

  if (booking.status === "EXPIRED" || booking.status === "CANCELLED") {
    // Money arrived for a booking that is no longer holding the vehicle. Never silently keep it:
    // raise an audit alert so staff refund it (or re-book the customer) manually.
    await writeAudit(tx, {
      actor,
      action: "PAYMENT_ON_INACTIVE_BOOKING",
      entityType: "booking",
      entityId: bookingId,
      newValues: { bookingStatus: booking.status, needsRefund: true },
      ip,
    });
  }
  return null;
}

/**
 * A PENDING_PAYMENT booking whose 15-minute hold has run out must not take new payments or receipts:
 * the vehicle may already be rebooked. Expire it now (lazily) and tell the customer.
 */
async function assertHoldValid(deps: Pick<Deps, "db" | "kv">, booking: { id: string; status: string; lockExpiresAt: Date | null }, now: Date) {
  if (booking.status === "PENDING_PAYMENT" && booking.lockExpiresAt && booking.lockExpiresAt <= now) {
    await expireStaleHolds({ db: deps.db, kv: deps.kv }, { now });
    throw Errors.conflict("BOOKING_EXPIRED", "Your 15-minute booking hold has expired. Please search again.");
  }
}
