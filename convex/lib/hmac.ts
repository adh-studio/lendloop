/**
 * HMAC-SHA256 request signing shared by every Convex <-> n8n call.
 *
 * Wire format (both directions):
 *   X-LendLoop-Timestamp: <unix seconds>
 *   X-LendLoop-Signature: v1=<hex(HMAC_SHA256(secret, `${timestamp}.${rawBody}`))>
 *
 * The timestamp is part of the signed string, so it cannot be changed without
 * invalidating the signature. Receivers reject anything older or newer than
 * MAX_SKEW_SECONDS, which bounds the replay window. Write endpoints are also
 * idempotent, so a replay inside the window cannot create duplicates.
 *
 * Uses Web Crypto only, so it runs unchanged in the Convex runtime, in Node
 * (tests) and in modern browsers.
 */

export const SIGNATURE_HEADER = "X-LendLoop-Signature";
export const TIMESTAMP_HEADER = "X-LendLoop-Timestamp";
export const SIGNATURE_VERSION = "v1";
export const MAX_SKEW_SECONDS = 5 * 60;

const encoder = new TextEncoder();

async function importKey(secret: string, usage: "sign" | "verify") {
  if (!secret || secret.length < 32) {
    // Refuse weak or missing secrets instead of silently signing with them.
    throw new Error("HMAC secret must be at least 32 characters");
  }
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    [usage],
  );
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

function fromHex(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-f]*$/i.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function signingInput(timestamp: string, rawBody: string): string {
  return `${timestamp}.${rawBody}`;
}

export async function sign(secret: string, timestamp: string, rawBody: string): Promise<string> {
  const key = await importKey(secret, "sign");
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(signingInput(timestamp, rawBody)));
  return `${SIGNATURE_VERSION}=${toHex(mac)}`;
}

/** Builds the headers for an outgoing signed request. */
export async function signedHeaders(
  secret: string,
  rawBody: string,
  nowMs: number = Date.now(),
): Promise<Record<string, string>> {
  const timestamp = Math.floor(nowMs / 1000).toString();
  return {
    "Content-Type": "application/json",
    [TIMESTAMP_HEADER]: timestamp,
    [SIGNATURE_HEADER]: await sign(secret, timestamp, rawBody),
  };
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: "missing_headers" | "bad_timestamp" | "stale_timestamp" | "bad_signature" };

export async function verify(params: {
  secret: string;
  rawBody: string;
  timestamp: string | null;
  signature: string | null;
  nowMs?: number;
}): Promise<VerifyResult> {
  const { secret, rawBody, timestamp, signature } = params;
  const nowMs = params.nowMs ?? Date.now();
  if (!timestamp || !signature) return { ok: false, reason: "missing_headers" };
  if (!/^\d{1,12}$/.test(timestamp)) return { ok: false, reason: "bad_timestamp" };

  const skew = Math.abs(nowMs / 1000 - Number(timestamp));
  if (skew > MAX_SKEW_SECONDS) return { ok: false, reason: "stale_timestamp" };

  const prefix = `${SIGNATURE_VERSION}=`;
  if (!signature.startsWith(prefix)) return { ok: false, reason: "bad_signature" };
  const provided = fromHex(signature.slice(prefix.length));
  if (!provided || provided.length !== 32) return { ok: false, reason: "bad_signature" };

  // crypto.subtle.verify performs a constant-time comparison of the MAC.
  const key = await importKey(secret, "verify");
  const valid = await crypto.subtle.verify(
    "HMAC",
    key,
    provided as Uint8Array<ArrayBuffer>,
    encoder.encode(signingInput(timestamp, rawBody)),
  );
  return valid ? { ok: true } : { ok: false, reason: "bad_signature" };
}
