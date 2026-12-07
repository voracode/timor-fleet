import { SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { hashIdNumber, normalizeIdNumber, normalizePhone } from "./nik";
import { DUMMY_HASH, hashPassword, verifyPassword } from "./password";
import { SESSION_COOKIE, clearedSessionCookie, readCookie, sessionCookie, signSession, verifySession } from "./session";

const SECRET = "a-test-secret-that-is-at-least-32-chars-long";

describe("sessions", () => {
  it("round-trips a user id", async () => {
    const token = await signSession("user-123", SECRET);
    expect(await verifySession(token, SECRET)).toBe("user-123");
  });

  it("rejects tampered, foreign-secret, expired and empty tokens", async () => {
    const token = await signSession("user-123", SECRET);
    expect(await verifySession(token.slice(0, -2) + "xx", SECRET)).toBeNull();
    expect(await verifySession(token, "another-secret-another-secret-another!")).toBeNull();
    expect(await verifySession(undefined, SECRET)).toBeNull();
    expect(await verifySession("", SECRET)).toBeNull();
    expect(await verifySession("not.a.jwt", SECRET)).toBeNull();

    const expired = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("user-123")
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
      .sign(new TextEncoder().encode(SECRET));
    expect(await verifySession(expired, SECRET)).toBeNull();
  });

  it("refuses an unsigned 'alg: none' token", async () => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const forged = `${b64({ alg: "none", typ: "JWT" })}.${b64({ sub: "admin", exp: Math.floor(Date.now() / 1000) + 3600 })}.`;
    expect(await verifySession(forged, SECRET)).toBeNull();
  });

  it("sets safe cookie attributes", () => {
    const dev = sessionCookie("tok", false);
    expect(dev).toMatch(/^tf_session=tok; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+$/);
    expect(sessionCookie("tok", true)).toMatch(/; Secure$/);
    expect(clearedSessionCookie(true)).toMatch(/Max-Age=0.*Secure$/);
  });

  it("reads the session cookie among others", () => {
    const req = new Request("http://x.test", { headers: { cookie: `a=1; ${SESSION_COOKIE}=abc%2Fdef; b=2` } });
    expect(readCookie(req, SESSION_COOKIE)).toBe("abc/def");
    expect(readCookie(req, "missing")).toBeUndefined();
    expect(readCookie(new Request("http://x.test"), SESSION_COOKIE)).toBeUndefined();
  });
});

describe("passwords (scrypt)", () => {
  it("verifies the right password only, with a unique salt each time", async () => {
    const h1 = await hashPassword("correct horse battery");
    const h2 = await hashPassword("correct horse battery");
    expect(h1).not.toBe(h2);
    expect(h1.startsWith("scrypt$32768$8$1$")).toBe(true);
    expect(await verifyPassword("correct horse battery", h1)).toBe(true);
    expect(await verifyPassword("correct horse batterY", h1)).toBe(false);
    expect(await verifyPassword("", h1)).toBe(false);
  });

  it("never throws on malformed stored hashes, and the dummy hash never verifies", async () => {
    expect(await verifyPassword("x", "")).toBe(false);
    expect(await verifyPassword("x", "bcrypt$whatever")).toBe(false);
    expect(await verifyPassword("anything", DUMMY_HASH)).toBe(false);
  });
});

describe("ID number hashing", () => {
  const PEPPER = "pepper-pepper-pepper";

  it("normalises formatting so the same number always matches", () => {
    expect(normalizeIdNumber(" 5301-0123 4567 ")).toBe("530101234567");
    expect(hashIdNumber("5301-0123 4567", PEPPER)).toBe(hashIdNumber("530101234567", PEPPER));
    expect(hashIdNumber("ab123456", PEPPER)).toBe(hashIdNumber("AB-123 456", PEPPER));
  });

  it("depends on the pepper and never contains the number", () => {
    const a = hashIdNumber("530101234567", PEPPER);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).not.toContain("530101234567");
    expect(hashIdNumber("530101234567", "another-pepper-1234")).not.toBe(a);
  });

  it("rejects implausibly short numbers", () => {
    expect(() => hashIdNumber("12", PEPPER)).toThrow(RangeError);
  });

  it("normalises phone numbers for blacklist matching", () => {
    expect(normalizePhone("+670 7712-3456")).toBe("+67077123456");
    expect(normalizePhone("(670) 77123456")).toBe("67077123456");
    expect(normalizePhone("+670+7712")).toBe("+6707712");
  });
});
