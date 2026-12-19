/**
 * HMAC-SHA256 request signing, used in both directions (Convex ⇄ n8n).
 *
 *   X-LendLoop-Timestamp: <unix seconds>
 *   X-LendLoop-Signature: v1=<hex HMAC-SHA256(secret, canonical)>
 *
 *   canonical = `${timestamp}.${METHOD}.${path}.${rawBody}`
 *
 * - The timestamp bounds replay to a ±5 minute window.
 * - METHOD and path bind the signature to one endpoint, so a captured request
 *   can't be replayed against a different route.
 * - The raw body is signed byte-for-byte, and verified *before* it is parsed.
 * - The `v1=` prefix allows rotating the scheme later without ambiguity.
 *
 * Uses Web Crypto (available in Convex's default runtime); `crypto.subtle.verify`
 * compares in constant time.
 */

export const TIMESTAMP_HEADER = "x-lendloop-timestamp";
export const SIGNATURE_HEADER = "x-lendloop-signature";
export const SIGNATURE_VERSION = "v1";
export const DEFAULT_TOLERANCE_SECONDS = 300;

const encoder = new TextEncoder();

export function canonicalString(
  timestamp: string,
  method: string,
  path: string,
  body: string,
): string {
  return `${timestamp}.${method.toUpperCase()}.${path}.${body}`;
}

async function importKey(secret: string, usage: "sign" | "verify") {
  if (secret.length < 32) {
    // Refuse weak secrets outright rather than "working" insecurely.
    throw new Error("HMAC secret must be at least 32 characters.");
  }
  return await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

function toHex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  const out = new Uint8Array(new ArrayBuffer(32));
  for (let i = 0; i < 32; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

export type SignedHeaders = {
  [TIMESTAMP_HEADER]: string;
  [SIGNATURE_HEADER]: string;
};

/** Produces the two headers to attach to an outgoing request. */
export async function signRequest(args: {
  secret: string;
  method: string;
  path: string;
  body: string;
  nowMs?: number;
}): Promise<SignedHeaders> {
  const timestamp = Math.floor((args.nowMs ?? Date.now()) / 1000).toString();
  const key = await importKey(args.secret, "sign");
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(canonicalString(timestamp, args.method, args.path, args.body)),
  );
  return {
    [TIMESTAMP_HEADER]: timestamp,
    [SIGNATURE_HEADER]: `${SIGNATURE_VERSION}=${toHex(mac)}`,
  };
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: "missing_headers" | "stale_timestamp" | "malformed_signature" | "bad_signature" };

/** Verifies an incoming request. Callers should respond 401 on any failure, without detail. */
export async function verifyRequest(args: {
  secret: string;
  method: string;
  path: string;
  body: string;
  timestamp: string | null;
  signature: string | null;
  nowMs?: number;
  toleranceSeconds?: number;
}): Promise<VerifyResult> {
  const { timestamp, signature } = args;
  if (!timestamp || !signature) return { ok: false, reason: "missing_headers" };

  if (!/^\d{1,12}$/.test(timestamp)) return { ok: false, reason: "stale_timestamp" };
  const nowSeconds = Math.floor((args.nowMs ?? Date.now()) / 1000);
  const tolerance = args.toleranceSeconds ?? DEFAULT_TOLERANCE_SECONDS;
  if (Math.abs(nowSeconds - Number(timestamp)) > tolerance) {
    return { ok: false, reason: "stale_timestamp" };
  }

  const [version, hex] = signature.split("=", 2);
  const mac = version === SIGNATURE_VERSION && hex ? fromHex(hex) : null;
  if (!mac) return { ok: false, reason: "malformed_signature" };

  const key = await importKey(args.secret, "verify");
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    mac,
    encoder.encode(canonicalString(timestamp, args.method, args.path, args.body)),
  );
  return valid ? { ok: true } : { ok: false, reason: "bad_signature" };
}
