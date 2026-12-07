/**
 * End-to-end through the REAL route handlers (cookies, CSRF, validation, error shapes) against a real
 * Postgres engine. Only external services (Redis, S3, Stripe) are replaced by in-memory fakes.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { AppConfig } from "@/server/config";
import { setContainer } from "@/server/container";
import { MemoryKeyValueStore } from "@/server/kv";
import { FakeObjectStorage } from "@/server/storage/s3";
import { FakeStripeGateway, paymentIntentSucceeded } from "@/server/testing/fake-stripe";
import { createUser, createVehicle } from "@/server/testing/factories";
import { startTestDatabase, type TestDatabase } from "@/server/testing/test-db";
import { hashPassword } from "@/server/auth/password";
import { GET as availability } from "./availability/route";
import { POST as login } from "./auth/login/route";
import { POST as register } from "./auth/register/route";
import { GET as me } from "./me/route";
import { GET as listBookings, POST as createBooking } from "./bookings/route";
import { GET as getBooking } from "./bookings/[id]/route";
import { POST as transition } from "./bookings/[id]/transition/route";
import { POST as pay } from "./bookings/[id]/payments/route";
import { POST as stripeWebhook } from "./payments/webhook/stripe/route";
import { POST as presign } from "./uploads/presign/route";
import { POST as cron } from "./internal/cron/expire-holds/route";

const APP = "http://localhost:3000";
const CRON_SECRET = "cron-secret-cron-secret";

let t: TestDatabase;
let kv: MemoryKeyValueStore;
let stripe: FakeStripeGateway;
let storage: FakeObjectStorage;

beforeAll(async () => {
  t = await startTestDatabase();
}, 120_000);
afterAll(async () => {
  setContainer(undefined);
  await t?.stop();
});
beforeEach(async () => {
  await t.reset();
  kv = new MemoryKeyValueStore();
  stripe = new FakeStripeGateway();
  storage = new FakeObjectStorage();
  const config: AppConfig = {
    databaseUrl: t.url,
    authSecret: "a-test-secret-that-is-at-least-32-chars-long",
    nikHashPepper: "pepper-pepper-pepper",
    cronSecret: CRON_SECRET,
    appUrl: APP,
    isProduction: false,
    holdMinutes: 15,
  };
  setContainer({ config, db: t.db, kv, storage, stripe });
});

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;

async function call(
  handler: unknown,
  opts: { method?: string; path?: string; body?: unknown; cookie?: string; headers?: Record<string, string>; params?: Record<string, string>; rawBody?: string; origin?: string | null },
) {
  const method = opts.method ?? "GET";
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.origin !== null && method !== "GET") headers.origin = opts.origin ?? APP;
  let body: string | undefined;
  if (opts.rawBody !== undefined) body = opts.rawBody;
  else if (opts.body !== undefined) {
    headers["content-type"] ??= "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await (handler as Handler)(new Request(`${APP}${opts.path ?? "/api"}`, { method, headers, body }), { params: Promise.resolve((opts.params ?? {}) as never) });
  const text = await res.text();
  let json: { data?: any; error?: { code: string; message: string; details?: any } } = {};
  try {
    json = JSON.parse(text);
  } catch {
    /* non-JSON body */
  }
  return { status: res.status, json, headers: res.headers, text };
}

const cookieOf = (res: { headers: Headers }) => (res.headers.get("set-cookie") ?? "").split(";")[0]!;
const futureWindow = (days = 10, length = 2) => {
  const start = new Date(Date.now() + days * 86_400_000);
  return { start: start.toISOString(), end: new Date(start.getTime() + length * 86_400_000).toISOString() };
};

async function signedUp(email = "maria@example.test") {
  const res = await call(register, { method: "POST", path: "/api/auth/register", body: { name: "Maria Soares", email, phone: "+670 7712 3456", password: "correct horse battery", preferredLocale: "pt" } });
  expect(res.status).toBe(201);
  return { cookie: cookieOf(res), user: res.json.data.user };
}

describe("auth", () => {
  it("registers a CUSTOMER, sets a hardened cookie, and /me works with it", async () => {
    const res = await call(register, { method: "POST", path: "/api/auth/register", body: { name: "Maria Soares", email: "Maria@Example.test", phone: "+670 7712 3456", password: "correct horse battery" } });
    expect(res.status).toBe(201);
    expect(res.json.data.user).toMatchObject({ email: "maria@example.test", role: "CUSTOMER", preferredLocale: "en" });
    expect(res.json.data.user).not.toHaveProperty("passwordHash");
    expect(res.headers.get("set-cookie")).toMatch(/HttpOnly; SameSite=Lax/);

    const who = await call(me, { cookie: cookieOf(res), path: "/api/me" });
    expect(who.status).toBe(200);
    expect(who.json.data.user.email).toBe("maria@example.test");
    expect(who.json.data.kyc).toEqual({ submitted: false, isVerified: false });
    expect((await t.db.user.findFirstOrThrow()).phone).toBe("+67077123456"); // stored normalised
  });

  it("never lets self-registration choose a role", async () => {
    const res = await call(register, { method: "POST", path: "/api/auth/register", body: { name: "Mallory", email: "m@example.test", phone: "+67077000000", password: "correct horse battery", role: "OWNER" } });
    expect(res.json.data.user.role).toBe("CUSTOMER");
  });

  it("rejects duplicates, weak passwords and bad input with consistent errors", async () => {
    await signedUp();
    const dup = await call(register, { method: "POST", path: "/api/auth/register", body: { name: "Other", email: "maria@example.test", phone: "+67077000001", password: "correct horse battery" } });
    expect(dup).toMatchObject({ status: 409 });
    expect(dup.json.error?.code).toBe("EMAIL_TAKEN");

    const weak = await call(register, { method: "POST", path: "/api/auth/register", body: { name: "X Y", email: "w@example.test", phone: "+67077000002", password: "short" } });
    expect(weak.status).toBe(422);
    expect(weak.json.error?.details[0].path).toBe("password");
  });

  it("logs in with the right password only, without revealing which part was wrong", async () => {
    await t.db.user.create({ data: { name: "Ana", email: "ana@example.test", phone: "+67077000003", passwordHash: await hashPassword("correct horse battery"), role: "ADMIN" } });

    const ok = await call(login, { method: "POST", path: "/api/auth/login", body: { email: "ana@example.test", password: "correct horse battery" } });
    expect(ok.status).toBe(200);
    expect(ok.json.data.user.role).toBe("ADMIN");

    const wrongPw = await call(login, { method: "POST", path: "/api/auth/login", body: { email: "ana@example.test", password: "wrong wrong wrong" } });
    const noUser = await call(login, { method: "POST", path: "/api/auth/login", body: { email: "ghost@example.test", password: "wrong wrong wrong" } });
    expect(wrongPw.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPw.json.error?.message).toBe(noUser.json.error?.message);
  });

  it("rate-limits repeated failed logins for one email", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 10; i++) {
      statuses.push((await call(login, { method: "POST", path: "/api/auth/login", body: { email: "victim@example.test", password: `guess-number-${i}` } })).status);
    }
    expect(statuses.slice(0, 8).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(8)).toEqual([429, 429]);
  });

  it("disabled accounts lose access immediately, even with a valid cookie", async () => {
    const { cookie, user } = await signedUp();
    await t.db.user.update({ where: { id: user.id }, data: { isActive: false } });
    expect((await call(me, { cookie, path: "/api/me" })).status).toBe(401);
  });
});

describe("request hygiene", () => {
  it("401 without a session, 415 for non-JSON, 400 for broken JSON, 422 for bad fields", async () => {
    expect((await call(createBooking, { method: "POST", path: "/api/bookings", body: {} })).status).toBe(401);

    const { cookie } = await signedUp();
    expect((await call(createBooking, { method: "POST", path: "/api/bookings", cookie, rawBody: "x=1", headers: { "content-type": "text/plain" } })).status).toBe(415);
    expect((await call(createBooking, { method: "POST", path: "/api/bookings", cookie, rawBody: "{oops", headers: { "content-type": "application/json" } })).status).toBe(400);
    const bad = await call(createBooking, { method: "POST", path: "/api/bookings", cookie, body: { vehicleId: "nope", serviceType: "FLY", start: "x", end: "y" } });
    expect(bad.status).toBe(422);
    expect(bad.json.error?.code).toBe("VALIDATION_ERROR");
  });

  it("blocks cross-site state-changing requests even with a valid cookie (CSRF)", async () => {
    const { cookie } = await signedUp();
    const v = await createVehicle(t.db);
    const w = futureWindow();
    const evil = await call(createBooking, { method: "POST", path: "/api/bookings", cookie, origin: "https://evil.example", body: { vehicleId: v.id, serviceType: "WITH_DRIVER", ...w } });
    expect(evil.status).toBe(403);
    expect(await t.db.booking.count()).toBe(0);
  });

  it("role gates: customers cannot verify payments or use staff-only transitions", async () => {
    const { cookie } = await signedUp();
    const res = await call(transition, { method: "POST", path: "/x", cookie, params: { id: "00000000-0000-4000-8000-000000000000" }, body: { to: "CONFIRMED" } });
    expect(res.status).toBe(403);
    const notUuid = await call(getBooking, { path: "/x", cookie, params: { id: "not-a-uuid" } });
    expect(notUuid.status).toBe(404);
  });
});

describe("customer journey over HTTP", () => {
  it("search → book → conflict for others → pay by card (webhook) → confirmed", async () => {
    const vehicle = await createVehicle(t.db, { basePricePerDay: "40.00", depositAmount: "200.00" });
    const maria = await signedUp("maria@example.test");
    const joao = await signedUp("joao@example.test");
    const w = futureWindow(10, 2);

    // 1. public availability search, with price breakdown and buffer
    const search = await call(availability, { path: `/api/availability?start=${encodeURIComponent(w.start)}&end=${encodeURIComponent(w.end)}&serviceType=WITH_DRIVER&locale=pt` });
    expect(search.status).toBe(200);
    const found = search.json.data.vehicles.find((x: { id: string }) => x.id === vehicle.id);
    expect(found.quote).toMatchObject({ days: 2, baseAmount: "80.00", totalAmount: "80.00", depositAmount: "200.00", currency: "USD" });
    expect(found.description).toBe("Veículo de teste"); // localised from the JSONB column
    expect(new Date(found.effectiveEndTime).getTime() - new Date(w.end).getTime()).toBe(2 * 3_600_000);

    // 2. book
    const booked = await call(createBooking, { method: "POST", path: "/api/bookings", cookie: maria.cookie, body: { vehicleId: vehicle.id, serviceType: "WITH_DRIVER", ...w } });
    expect(booked.status).toBe(201);
    const booking = booked.json.data.booking;
    expect(booking).toMatchObject({ status: "PENDING_PAYMENT", serviceType: "WITH_DRIVER", currency: "USD" });
    expect(booking.vehicle).not.toHaveProperty("plateNumber"); // plate is hidden until confirmed

    // 3. the vehicle is no longer offered, and a second customer gets a clean 409
    const again = await call(availability, { path: `/api/availability?start=${encodeURIComponent(w.start)}&end=${encodeURIComponent(w.end)}` });
    expect(again.json.data.vehicles.map((x: { id: string }) => x.id)).not.toContain(vehicle.id);
    const clash = await call(createBooking, { method: "POST", path: "/api/bookings", cookie: joao.cookie, body: { vehicleId: vehicle.id, serviceType: "WITH_DRIVER", ...w } });
    expect(clash.status).toBe(409);
    expect(clash.json.error?.code).toBe("VEHICLE_UNAVAILABLE");

    // 4. other people cannot read Maria's booking
    expect((await call(getBooking, { path: "/x", cookie: joao.cookie, params: { id: booking.id } })).status).toBe(404);
    expect((await call(getBooking, { path: "/x", cookie: maria.cookie, params: { id: booking.id } })).status).toBe(200);

    // 5. start a card payment: amount is decided by the server, the client sends none
    const started = await call(pay, { method: "POST", path: "/x", cookie: maria.cookie, params: { id: booking.id }, body: { method: "STRIPE", type: "FULL_PAYMENT", amount: "0.01" } });
    expect(started.status).toBe(201);
    expect(started.json.data).toMatchObject({ amount: "80", currency: "USD" });
    expect(started.json.data.stripe.clientSecret).toMatch(/secret/);
    const intentId = (await t.db.payment.findFirstOrThrow()).gatewayRef!;

    // 6. Stripe calls the webhook (signed). Replaying it is harmless.
    const event = paymentIntentSucceeded({ intentId, amountCents: 8000 });
    const { raw, signature } = stripe.sign(event);
    const hook = () => call(stripeWebhook, { method: "POST", path: "/api/payments/webhook/stripe", rawBody: raw, headers: { "stripe-signature": signature, "content-type": "application/json" }, origin: null });
    const first = await hook();
    const replay = await hook();
    expect(first.status).toBe(200);
    expect(first.json).toMatchObject({ received: true, duplicate: false });
    expect(replay.json).toMatchObject({ received: true, duplicate: true });

    // 7. booking confirmed; plate now visible; list view agrees
    const after = await call(getBooking, { path: "/x", cookie: maria.cookie, params: { id: booking.id } });
    expect(after.json.data.status).toBe("CONFIRMED");
    expect(after.json.data.vehicle.plateNumber).toBeTruthy();
    expect(after.json.data.payments).toHaveLength(1);
    expect(after.json.data.payments[0]).toMatchObject({ status: "PAID", method: "STRIPE" });
    expect(after.json.data.payments[0]).not.toHaveProperty("gatewayRef"); // customers don't see processor internals
    const mine = await call(listBookings, { cookie: maria.cookie, path: "/api/bookings" });
    expect(mine.json.data).toHaveLength(1);

    // 8. the customer can still cancel; nobody else can
    expect((await call(transition, { method: "POST", path: "/x", cookie: joao.cookie, params: { id: booking.id }, body: { to: "CANCELLED" } })).status).toBe(404);
    const cancelled = await call(transition, { method: "POST", path: "/x", cookie: maria.cookie, params: { id: booking.id }, body: { to: "CANCELLED", reason: "changed plans" } });
    expect(cancelled.status).toBe(200);
    expect(cancelled.json.data.status).toBe("CANCELLED");
  });

  it("self-drive needs KYC; presign is role-checked and returns a server-chosen key", async () => {
    const vehicle = await createVehicle(t.db);
    const { cookie, user } = await signedUp();
    const w = futureWindow();

    const blocked = await call(createBooking, { method: "POST", path: "/api/bookings", cookie, body: { vehicleId: vehicle.id, serviceType: "SELF_DRIVE", ...w } });
    expect(blocked.status).toBe(422);
    expect(blocked.json.error?.code).toBe("KYC_REQUIRED");

    const slot = await call(presign, { method: "POST", path: "/api/uploads/presign", cookie, body: { purpose: "KYC_ID", contentType: "image/webp", size: 150_000 } });
    expect(slot.status).toBe(201);
    expect(slot.json.data.key).toContain(`/${user.id}/id-`);
    expect(slot.json.data).toMatchObject({ method: "PUT", expiresInSec: 300 });

    const bad = await call(presign, { method: "POST", path: "/api/uploads/presign", cookie, body: { purpose: "KYC_ID", contentType: "application/x-msdownload", size: 1000 } });
    expect(bad.status).toBe(422);
  });
});

describe("webhook route", () => {
  it("rejects missing and forged signatures with 400 and does nothing", async () => {
    const ev = paymentIntentSucceeded({ intentId: "pi_x", amountCents: 100 });
    const { raw } = stripe.sign(ev);
    const noSig = await call(stripeWebhook, { method: "POST", path: "/w", rawBody: raw, origin: null, headers: { "content-type": "application/json" } });
    expect(noSig.status).toBe(400);
    expect(noSig.json.error?.code).toBe("MISSING_SIGNATURE");
    const forged = await call(stripeWebhook, { method: "POST", path: "/w", rawBody: raw, origin: null, headers: { "content-type": "application/json", "stripe-signature": "t=1700000000,v1=00" } });
    expect(forged.status).toBe(400);
    expect(forged.json.error?.code).toBe("INVALID_SIGNATURE");
  });

  it("needs no cookie and no Origin (it is authenticated by the signature alone)", async () => {
    const { raw, signature } = stripe.sign({ id: "evt_ping", object: "event", type: "customer.created", data: { object: {} } });
    const res = await call(stripeWebhook, { method: "POST", path: "/w", rawBody: raw, origin: null, headers: { "stripe-signature": signature } });
    expect(res.status).toBe(200);
    expect(res.json).toMatchObject({ received: true, handled: false });
  });
});

describe("cron: expire holds", () => {
  it("requires the bearer secret, then expires abandoned checkouts", async () => {
    const vehicle = await createVehicle(t.db);
    const cust = await createUser(t.db);
    await t.db.booking.create({
      data: {
        bookingCode: "TF-2612-OLDOLD", vehicleId: vehicle.id, customerId: cust.id, serviceType: "WITH_DRIVER",
        startTime: new Date(Date.now() + 5 * 86_400_000), endTime: new Date(Date.now() + 7 * 86_400_000), effectiveEndTime: new Date(Date.now() + 7 * 86_400_000 + 7_200_000),
        baseAmount: "80.00", totalAmount: "80.00", status: "PENDING_PAYMENT", lockExpiresAt: new Date(Date.now() - 60_000),
      },
    });

    expect((await call(cron, { method: "POST", path: "/c", origin: null })).status).toBe(401);
    expect((await call(cron, { method: "POST", path: "/c", origin: null, headers: { authorization: "Bearer wrong-secret-wrong!" } })).status).toBe(401);
    const ok = await call(cron, { method: "POST", path: "/c", origin: null, headers: { authorization: `Bearer ${CRON_SECRET}` } });
    expect(ok.status).toBe(200);
    expect(ok.json.data).toEqual({ expired: 1 });
    expect((await t.db.booking.findFirstOrThrow()).status).toBe("EXPIRED");
    const again = await call(cron, { method: "POST", path: "/c", origin: null, headers: { authorization: `Bearer ${CRON_SECRET}` } });
    expect(again.json.data).toEqual({ expired: 0 });
  });
});
