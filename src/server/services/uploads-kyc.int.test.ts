import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { hashIdNumber } from "../auth/nik";
import { ApiError } from "../http";
import { buildObjectKey, parseObjectKey } from "../storage/keys";
import { FakeObjectStorage } from "../storage/s3";
import { NOW, asAuthUser, auditActions, createCustomerWithKyc, createDriver, createUser, createVehicle, insertBooking } from "../testing/factories";
import { startTestDatabase, type TestDatabase } from "../testing/test-db";
import { submitKyc } from "./kyc";
import { createDownloadUrl, createUploadSlot } from "./uploads";

let t: TestDatabase;
let storage: FakeObjectStorage;
const PEPPER = "pepper-pepper-pepper";

beforeAll(async () => {
  t = await startTestDatabase();
}, 120_000);
afterAll(async () => {
  await t?.stop();
});
beforeEach(async () => {
  await t.reset();
  storage = new FakeObjectStorage();
});

const fail = async (p: Promise<unknown>) => (await p.then(() => null, (e: unknown) => e)) as ApiError;
const slot = (user: Parameters<typeof asAuthUser>[0], body: Parameters<typeof createUploadSlot>[2]) => createUploadSlot({ db: t.db, storage }, asAuthUser(user), body, NOW);

describe("upload slots", () => {
  it("issues a server-chosen, owner-scoped key and a short-lived URL (the client never picks the path)", async () => {
    const c = await createUser(t.db);
    const r = await slot(c, { purpose: "KYC_ID", contentType: "image/webp", size: 200_000 });
    expect(r.key).toMatch(new RegExp(`^kyc/2026/12/${c.id}/id-[0-9a-f-]{36}\\.webp$`));
    expect(r).toMatchObject({ method: "PUT", expiresInSec: 300, maxBytes: 3 * 1024 * 1024 });
    expect(r.headers["Content-Type"]).toBe("image/webp");
    expect(parseObjectKey(r.key)).toMatchObject({ root: "kyc", userId: c.id, file: "id" });
  });

  it("enforces content type, size and role", async () => {
    const c = await createUser(t.db);
    const d = await createDriver(t.db);
    expect(await fail(slot(c, { purpose: "KYC_ID", contentType: "application/pdf", size: 1000 }))).toMatchObject({ code: "CONTENT_TYPE_NOT_ALLOWED" });
    expect(await fail(slot(c, { purpose: "KYC_ID", contentType: "text/html", size: 1000 }))).toMatchObject({ code: "CONTENT_TYPE_NOT_ALLOWED" });
    expect(await fail(slot(c, { purpose: "KYC_ID", contentType: "image/webp", size: 50 * 1024 * 1024 }))).toMatchObject({ code: "FILE_TOO_LARGE" });
    expect(await fail(slot(d, { purpose: "KYC_ID", contentType: "image/webp", size: 1000 }))).toMatchObject({ status: 403 }); // drivers don't upload KYC
    expect(await fail(slot(c, { purpose: "EXPENSE_RECEIPT", contentType: "image/webp", size: 1000 }))).toMatchObject({ status: 403 });
  });

  it("payment receipts need a booking you own (staff may upload for any)", async () => {
    const owner = await createCustomerWithKyc(t.db, storage);
    const stranger = await createUser(t.db);
    const admin = await createUser(t.db, { role: "ADMIN" });
    const b = await insertBooking(t.db, { customerId: owner.id, vehicleId: (await createVehicle(t.db)).id });

    expect(await fail(slot(owner, { purpose: "PAYMENT_PROOF", contentType: "application/pdf", size: 1000 }))).toMatchObject({ code: "BOOKING_REQUIRED" });
    expect((await slot(owner, { purpose: "PAYMENT_PROOF", contentType: "application/pdf", size: 1000, bookingId: b.id })).key).toMatch(/\.pdf$/);
    expect(await fail(slot(stranger, { purpose: "PAYMENT_PROOF", contentType: "image/jpeg", size: 1000, bookingId: b.id }))).toMatchObject({ status: 404 });
    expect((await slot(admin, { purpose: "PAYMENT_PROOF", contentType: "image/jpeg", size: 1000, bookingId: b.id })).key).toContain(b.id);
  });
});

describe("private downloads", () => {
  it("lets customers read only their own KYC files; strangers get 404, not 403", async () => {
    const a = await createCustomerWithKyc(t.db, storage);
    const b = await createCustomerWithKyc(t.db, storage);
    const profile = await t.db.customerProfile.findUniqueOrThrow({ where: { userId: a.id } });

    const mine = await createDownloadUrl({ db: t.db, storage }, asAuthUser(a), profile.ktpObjectKey!);
    expect(mine.url).toContain("download/");
    expect(mine.expiresInSec).toBe(300);
    expect(await fail(createDownloadUrl({ db: t.db, storage }, asAuthUser(b), profile.ktpObjectKey!))).toMatchObject({ status: 404 });
    expect(await auditActions(t.db)).not.toContain("KYC_DOCUMENT_ACCESSED"); // own access isn't an incident
  });

  it("lets staff read KYC files and audits every such access with their identity and IP", async () => {
    const a = await createCustomerWithKyc(t.db, storage);
    const admin = await createUser(t.db, { role: "ADMIN" });
    const profile = await t.db.customerProfile.findUniqueOrThrow({ where: { userId: a.id } });

    await createDownloadUrl({ db: t.db, storage }, asAuthUser(admin), profile.simObjectKey!, "10.0.0.7");
    const log = await t.db.auditLog.findFirstOrThrow({ where: { action: "KYC_DOCUMENT_ACCESSED" } });
    expect(log).toMatchObject({ actorId: admin.id, entityType: "customer_profile", entityId: a.id, ipAddress: "10.0.0.7" });
    expect(log.newValues).toMatchObject({ file: "license" });
  });

  it("rejects keys that aren't ones we issue (path tricks, other layouts)", async () => {
    const admin = await createUser(t.db, { role: "ADMIN" });
    for (const bad of ["../secret.txt", "kyc/../../x.webp", "public/logo.png", "kyc/2026/12/not-a-uuid/id-x.webp", ""]) {
      expect(await fail(createDownloadUrl({ db: t.db, storage }, asAuthUser(admin), bad)), bad).toMatchObject({ status: 400 });
    }
  });

  it("payment receipts: the booking's customer yes, other customers no; handover photos: assigned driver yes", async () => {
    const owner = await createCustomerWithKyc(t.db, storage);
    const other = await createCustomerWithKyc(t.db, storage);
    const driver = await createDriver(t.db);
    const otherDriver = await createDriver(t.db);
    const b = await insertBooking(t.db, { customerId: owner.id, vehicleId: (await createVehicle(t.db)).id, driverId: driver.id, status: "CONFIRMED" });

    const proof = buildObjectKey("PAYMENT_PROOF", { userId: owner.id, bookingId: b.id, contentType: "image/jpeg", now: NOW });
    const photo = buildObjectKey("HANDOVER_PHOTO", { userId: driver.id, bookingId: b.id, contentType: "image/jpeg", now: NOW });
    const deps = { db: t.db, storage };

    expect((await createDownloadUrl(deps, asAuthUser(owner), proof)).url).toBeTruthy();
    expect(await fail(createDownloadUrl(deps, asAuthUser(other), proof))).toMatchObject({ status: 404 });
    expect((await createDownloadUrl(deps, asAuthUser(driver), photo)).url).toBeTruthy();
    expect(await fail(createDownloadUrl(deps, asAuthUser(otherDriver), photo))).toMatchObject({ status: 404 });
    expect(await fail(createDownloadUrl(deps, asAuthUser(driver), proof))).toMatchObject({ status: 404 }); // drivers don't see payment proofs
  });
});

describe("submitKyc", () => {
  async function customerWithUploads() {
    const user = await createUser(t.db);
    const idKey = buildObjectKey("KYC_ID", { userId: user.id, contentType: "image/webp", now: NOW });
    const licKey = buildObjectKey("KYC_LICENSE", { userId: user.id, contentType: "image/webp", now: NOW });
    storage.simulateUpload(idKey);
    storage.simulateUpload(licKey);
    return { user, idKey, licKey };
  }
  const run = (u: Awaited<ReturnType<typeof createUser>>, body: Parameters<typeof submitKyc>[2]) =>
    submitKyc({ db: t.db, storage, nikHashPepper: PEPPER }, asAuthUser(u), body);

  it("stores a keyed HASH of the ID number (never the number), resets verification and keeps only object keys", async () => {
    const { user, idKey, licKey } = await customerWithUploads();
    const res = await run(user, { idNumber: "5301-0123 4567", ktpObjectKey: idKey, simObjectKey: licKey });
    expect(res).toEqual({ submitted: true, isVerified: false });

    const p = await t.db.customerProfile.findUniqueOrThrow({ where: { userId: user.id } });
    expect(p.nikHash).toBe(hashIdNumber("530101234567", PEPPER)); // normalisation: spaces/dashes ignored
    expect(JSON.stringify(p)).not.toContain("530101234567");
    expect(p).toMatchObject({ ktpObjectKey: idKey, simObjectKey: licKey, isVerified: false, isBlacklisted: false });
  });

  it("re-submitting new documents un-verifies the profile again", async () => {
    const { user, idKey, licKey } = await customerWithUploads();
    await run(user, { idNumber: "ABC123456", ktpObjectKey: idKey, simObjectKey: licKey });
    await t.db.customerProfile.update({ where: { userId: user.id }, data: { isVerified: true } });
    await run(user, { idNumber: "ABC123456", ktpObjectKey: idKey, simObjectKey: licKey });
    expect((await t.db.customerProfile.findUniqueOrThrow({ where: { userId: user.id } })).isVerified).toBe(false);
  });

  it("only accepts keys issued to THIS user, for the right document kind, that were really uploaded", async () => {
    const { user, idKey, licKey } = await customerWithUploads();
    const other = await customerWithUploads();

    expect(await fail(run(user, { idNumber: "ABC123456", ktpObjectKey: other.idKey, simObjectKey: licKey }))).toMatchObject({ status: 400 });
    expect(await fail(run(user, { idNumber: "ABC123456", ktpObjectKey: licKey, simObjectKey: idKey }))).toMatchObject({ status: 400 }); // swapped kinds
    expect(await fail(run(user, { idNumber: "ABC123456", ktpObjectKey: "kyc/x", simObjectKey: licKey }))).toMatchObject({ status: 400 });

    storage.objects.delete(idKey);
    expect(await fail(run(user, { idNumber: "ABC123456", ktpObjectKey: idKey, simObjectKey: licKey }))).toMatchObject({ code: "UPLOAD_MISSING" });
    storage.simulateUpload(idKey, 20 * 1024 * 1024);
    expect(await fail(run(user, { idNumber: "ABC123456", ktpObjectKey: idKey, simObjectKey: licKey }))).toMatchObject({ code: "FILE_TOO_LARGE" });
  });

  it("flags a new account that reuses a blacklisted person's ID number — silently, with an admin alert", async () => {
    await createCustomerWithKyc(t.db, storage, { blacklisted: true, nikHash: hashIdNumber("987654321", PEPPER) });
    const { user, idKey, licKey } = await customerWithUploads();

    const res = await run(user, { idNumber: "98765-4321", ktpObjectKey: idKey, simObjectKey: licKey });
    expect(res).toEqual({ submitted: true, isVerified: false }); // customer learns nothing

    const p = await t.db.customerProfile.findUniqueOrThrow({ where: { userId: user.id } });
    expect(p.isBlacklisted).toBe(true);
    expect(await auditActions(t.db)).toContain("BLACKLIST_MATCH");
  });

  it("flags a new account that reuses a blacklisted person's phone number", async () => {
    await createCustomerWithKyc(t.db, storage, { blacklisted: true, phone: "+67077999999" });
    const user = await createUser(t.db, { phone: "+67077999999" });
    const idKey = buildObjectKey("KYC_ID", { userId: user.id, contentType: "image/webp", now: NOW });
    const licKey = buildObjectKey("KYC_LICENSE", { userId: user.id, contentType: "image/webp", now: NOW });
    storage.simulateUpload(idKey);
    storage.simulateUpload(licKey);
    await run(user, { idNumber: "ZZ1234567", ktpObjectKey: idKey, simObjectKey: licKey });
    expect((await t.db.customerProfile.findUniqueOrThrow({ where: { userId: user.id } })).isBlacklisted).toBe(true);
  });

  it("rejects an implausible ID number", async () => {
    const { user, idKey, licKey } = await customerWithUploads();
    expect(await fail(run(user, { idNumber: "12", ktpObjectKey: idKey, simObjectKey: licKey }))).toMatchObject({ code: "INVALID_ID_NUMBER" });
  });
});
