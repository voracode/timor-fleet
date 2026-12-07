import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { ApiError } from "../http";
import { asAuthUser, auditActions, createUser } from "../testing/factories";
import { startTestDatabase, type TestDatabase } from "../testing/test-db";
import { contactInput, countOpenContactMessages, listContactMessages, setMessageHandled, submitContactMessage } from "./contact";

let t: TestDatabase;

beforeAll(async () => {
  t = await startTestDatabase();
}, 120_000);
afterAll(async () => {
  await t?.stop();
});
beforeEach(async () => {
  await t.reset();
});

const fail = async (p: Promise<unknown>) => (await p.then(() => null, (e: unknown) => e)) as ApiError;
const valid = { name: "Ana Soares", email: "Ana@Example.com ", message: "Do you rent a van with a driver for Saturday?", locale: "pt" };

describe("contact form input", () => {
  it("normalises the email, trims fields and turns empty optionals into undefined", () => {
    const out = contactInput.parse({ ...valid, phone: "  ", subject: "" });
    expect(out.email).toBe("ana@example.com");
    expect(out.phone).toBeUndefined();
    expect(out.subject).toBeUndefined();
  });

  it("rejects a too-short message, a bad email and an unknown language", () => {
    expect(contactInput.safeParse({ ...valid, message: "Hi" }).success).toBe(false);
    expect(contactInput.safeParse({ ...valid, email: "nope" }).success).toBe(false);
    expect(contactInput.safeParse({ ...valid, locale: "xx" }).success).toBe(false);
  });
});

describe("submitContactMessage", () => {
  it("stores the message with the visitor's language and IP", async () => {
    const res = await submitContactMessage(t.db, contactInput.parse({ ...valid, phone: "+670 7700 0000" }), "203.0.113.7");
    expect(res.stored).toBe(true);
    const [row] = await listContactMessages(t.db, "open");
    expect(row).toMatchObject({ name: "Ana Soares", email: "ana@example.com", phone: "+670 7700 0000", locale: "pt", ipAddress: "203.0.113.7", handledAt: null });
  });

  it("silently drops honeypot hits (a bot gets a normal answer but nothing is stored)", async () => {
    const res = await submitContactMessage(t.db, contactInput.parse({ ...valid, website: "http://spam.example" }));
    expect(res.stored).toBe(false);
    expect(await countOpenContactMessages(t.db)).toBe(0);
  });
});

describe("back office", () => {
  it("lists open messages oldest first, and handled ones after marking", async () => {
    await submitContactMessage(t.db, contactInput.parse({ ...valid, name: "First Person" }));
    await submitContactMessage(t.db, contactInput.parse({ ...valid, name: "Second Person" }));
    const admin = asAuthUser(await createUser(t.db, { role: "ADMIN" }));

    const open = await listContactMessages(t.db, "open");
    expect(open.map((m) => m.name)).toEqual(["First Person", "Second Person"]);

    await setMessageHandled(t.db, admin, open[0]!.id, { handled: true });
    expect((await listContactMessages(t.db, "open")).map((m) => m.name)).toEqual(["Second Person"]);
    expect((await listContactMessages(t.db, "handled")).map((m) => m.name)).toEqual(["First Person"]);
    expect(await countOpenContactMessages(t.db)).toBe(1);
    expect(await auditActions(t.db, open[0]!.id)).toEqual(["CONTACT_MESSAGE_HANDLED"]);

    await setMessageHandled(t.db, admin, open[0]!.id, { handled: false });
    expect(await countOpenContactMessages(t.db)).toBe(2);
  });

  it("only staff can mark a message, and an unknown id is a 404", async () => {
    await submitContactMessage(t.db, contactInput.parse(valid));
    const [m] = await listContactMessages(t.db, "all");
    const customer = asAuthUser(await createUser(t.db, { role: "CUSTOMER" }));
    const admin = asAuthUser(await createUser(t.db, { role: "ADMIN" }));
    expect((await fail(setMessageHandled(t.db, customer, m!.id, { handled: true }))).status).toBe(403);
    expect((await fail(setMessageHandled(t.db, admin, "00000000-0000-4000-8000-000000000000", { handled: true }))).status).toBe(404);
  });
});
