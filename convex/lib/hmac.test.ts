import { describe, expect, test } from "vitest";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, signRequest, verifyRequest } from "./hmac";

const secret = "s".repeat(40);
const base = { secret, method: "POST", path: "/n8n/activity", body: '{"a":1}' };

async function signedHeaders(nowMs = Date.now()) {
  const h = await signRequest({ ...base, nowMs });
  return { timestamp: h[TIMESTAMP_HEADER], signature: h[SIGNATURE_HEADER] };
}

describe("hmac", () => {
  test("accepts a correctly signed request", async () => {
    expect(await verifyRequest({ ...base, ...(await signedHeaders()) })).toEqual({ ok: true });
  });

  test("rejects a tampered body", async () => {
    const r = await verifyRequest({ ...base, body: '{"a":2}', ...(await signedHeaders()) });
    expect(r).toEqual({ ok: false, reason: "bad_signature" });
  });

  test("binds the signature to method and path", async () => {
    const h = await signedHeaders();
    expect((await verifyRequest({ ...base, ...h, method: "GET" })).ok).toBe(false);
    expect((await verifyRequest({ ...base, ...h, path: "/n8n/overdue-loans" })).ok).toBe(false);
  });

  test("rejects a different secret", async () => {
    const r = await verifyRequest({ ...base, secret: "x".repeat(40), ...(await signedHeaders()) });
    expect(r.ok).toBe(false);
  });

  test("rejects replays outside the 5-minute window", async () => {
    const h = await signedHeaders(Date.now() - 6 * 60_000);
    expect(await verifyRequest({ ...base, ...h })).toEqual({ ok: false, reason: "stale_timestamp" });
  });

  test("rejects missing and malformed headers", async () => {
    expect((await verifyRequest({ ...base, timestamp: null, signature: null })).ok).toBe(false);
    const h = await signedHeaders();
    for (const signature of ["abc", "v2=" + "0".repeat(64), "v1=zz", h.signature.slice(3)]) {
      expect((await verifyRequest({ ...base, ...h, signature })).ok).toBe(false);
    }
  });

  test("refuses weak secrets", async () => {
    await expect(signRequest({ ...base, secret: "short" })).rejects.toThrow(/at least 32/);
  });
});
