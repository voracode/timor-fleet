import { describe, expect, it } from "vitest";
import { z } from "zod";
import { ApiError, Errors, assertSameOrigin, clientIp, handle, readJson } from "./http";

const APP = "https://timorfleet.example";
const post = (headers: Record<string, string> = {}, body = "{}") =>
  new Request(`${APP}/api/x`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });

describe("assertSameOrigin (CSRF)", () => {
  it("allows safe methods without checks", () => {
    expect(() => assertSameOrigin(new Request(`${APP}/api/x`), APP)).not.toThrow();
  });

  it("allows our own origin and blocks others", () => {
    expect(() => assertSameOrigin(post({ origin: APP }), APP)).not.toThrow();
    expect(() => assertSameOrigin(post({ origin: "https://evil.example" }), APP)).toThrow(ApiError);
    expect(() => assertSameOrigin(post({ origin: "https://timorfleet.example.evil.com" }), APP)).toThrow(ApiError);
    expect(() => assertSameOrigin(post({ origin: "http://timorfleet.example" }), APP)).toThrow(ApiError); // scheme matters
  });

  it("without an Origin header, only blocks requests the browser flags as cross-site", () => {
    expect(() => assertSameOrigin(post({ "sec-fetch-site": "cross-site" }), APP)).toThrow(ApiError);
    expect(() => assertSameOrigin(post({ "sec-fetch-site": "same-origin" }), APP)).not.toThrow();
    expect(() => assertSameOrigin(post(), APP)).not.toThrow(); // curl / server-to-server
  });
});

describe("handle()", () => {
  const call = async (fn: () => Promise<Response>) => {
    const res = await handle(fn)(new Request(APP), { params: Promise.resolve({}) });
    return { status: res.status, body: await res.json(), headers: res.headers };
  };

  it("turns ApiError into a stable JSON error", async () => {
    const r = await call(async () => {
      throw Errors.conflict("VEHICLE_UNAVAILABLE", "taken", { id: 1 });
    });
    expect(r.status).toBe(409);
    expect(r.body).toEqual({ error: { code: "VEHICLE_UNAVAILABLE", message: "taken", details: { id: 1 } } });
    expect(r.headers.get("x-request-id")).toBeTruthy();
  });

  it("turns validation failures into 422 with field paths", async () => {
    const r = await call(async () => {
      z.object({ email: z.string().email() }).parse({ email: "nope" });
      return new Response();
    });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe("VALIDATION_ERROR");
    expect(r.body.error.details[0].path).toBe("email");
  });

  it("hides internals of unexpected errors but gives a request id for log lookup", async () => {
    const quiet = console.error;
    console.error = () => undefined;
    try {
      const r = await call(async () => {
        throw new Error("password=hunter2 connection string leaked");
      });
      expect(r.status).toBe(500);
      expect(JSON.stringify(r.body)).not.toContain("hunter2");
      expect(r.body.error.details.requestId).toBe(r.headers.get("x-request-id"));
    } finally {
      console.error = quiet;
    }
  });

  it("adds Retry-After to rate-limit errors", async () => {
    const r = await call(async () => {
      throw Errors.tooMany(120);
    });
    expect(r.status).toBe(429);
    expect(r.headers.get("retry-after")).toBe("120");
  });
});

describe("readJson", () => {
  const schema = z.object({ n: z.number() });

  it("parses valid JSON", async () => {
    expect(await readJson(post({}, '{"n":1}'), schema)).toEqual({ n: 1 });
  });

  it("demands application/json (415), rejects malformed JSON (400) and invalid shapes (zod)", async () => {
    const wrongType = new Request(`${APP}/api/x`, { method: "POST", headers: { "content-type": "text/plain" }, body: '{"n":1}' });
    await expect(readJson(wrongType, schema)).rejects.toMatchObject({ status: 415 });
    await expect(readJson(post({}, "{not json"), schema)).rejects.toMatchObject({ status: 400 });
    await expect(readJson(post({}, '{"n":"x"}'), schema)).rejects.toBeInstanceOf(z.ZodError);
  });
});

describe("clientIp", () => {
  it("uses the first X-Forwarded-For hop", () => {
    expect(clientIp(new Request(APP, { headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" } }))).toBe("203.0.113.9");
    expect(clientIp(new Request(APP))).toBeNull();
  });
});
