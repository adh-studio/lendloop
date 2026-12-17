import { describe, expect, it } from "vitest";
import { MAX_SKEW_SECONDS, sign, signedHeaders, verify } from "@/convex/lib/hmac";

const SECRET = "test-secret-that-is-long-enough-0123456789";
const body = JSON.stringify({ hello: "neighbor" });
const now = 1_766_000_000_000;
const ts = String(Math.floor(now / 1000));

describe("hmac", () => {
  it("accepts a valid signature", async () => {
    const signature = await sign(SECRET, ts, body);
    expect(signature).toMatch(/^v1=[0-9a-f]{64}$/);
    expect(await verify({ secret: SECRET, rawBody: body, timestamp: ts, signature, nowMs: now })).toEqual({ ok: true });
  });

  it("matches a known Node crypto HMAC (same scheme n8n uses)", async () => {
    const { createHmac } = await import("node:crypto");
    const expected = "v1=" + createHmac("sha256", SECRET).update(`${ts}.${body}`).digest("hex");
    expect(await sign(SECRET, ts, body)).toBe(expected);
  });

  it("rejects a tampered body", async () => {
    const signature = await sign(SECRET, ts, body);
    const result = await verify({ secret: SECRET, rawBody: body + " ", timestamp: ts, signature, nowMs: now });
    expect(result).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("rejects a tampered timestamp because it is signed", async () => {
    const signature = await sign(SECRET, ts, body);
    const other = String(Number(ts) + 1);
    expect(await verify({ secret: SECRET, rawBody: body, timestamp: other, signature, nowMs: now })).toMatchObject({
      ok: false,
      reason: "bad_signature",
    });
  });

  it("rejects the wrong secret", async () => {
    const signature = await sign(SECRET.replace("0", "1"), ts, body);
    expect((await verify({ secret: SECRET, rawBody: body, timestamp: ts, signature, nowMs: now })).ok).toBe(false);
  });

  it("rejects stale and future timestamps (replay window)", async () => {
    const signature = await sign(SECRET, ts, body);
    const late = now + (MAX_SKEW_SECONDS + 1) * 1000;
    const early = now - (MAX_SKEW_SECONDS + 1) * 1000;
    expect(await verify({ secret: SECRET, rawBody: body, timestamp: ts, signature, nowMs: late })).toMatchObject({
      reason: "stale_timestamp",
    });
    expect(await verify({ secret: SECRET, rawBody: body, timestamp: ts, signature, nowMs: early })).toMatchObject({
      reason: "stale_timestamp",
    });
  });

  it("rejects missing or malformed headers", async () => {
    expect(await verify({ secret: SECRET, rawBody: body, timestamp: null, signature: "v1=00", nowMs: now })).toMatchObject({
      reason: "missing_headers",
    });
    expect(await verify({ secret: SECRET, rawBody: body, timestamp: "abc", signature: "v1=00", nowMs: now })).toMatchObject({
      reason: "bad_timestamp",
    });
    expect(await verify({ secret: SECRET, rawBody: body, timestamp: ts, signature: "v0=zz", nowMs: now })).toMatchObject({
      reason: "bad_signature",
    });
  });

  it("refuses weak secrets", async () => {
    await expect(sign("short", ts, body)).rejects.toThrow(/at least 32/);
  });

  it("builds signed headers that verify", async () => {
    const headers = await signedHeaders(SECRET, body, now);
    const result = await verify({
      secret: SECRET,
      rawBody: body,
      timestamp: headers["X-LendLoop-Timestamp"],
      signature: headers["X-LendLoop-Signature"],
      nowMs: now,
    });
    expect(result.ok).toBe(true);
  });
});
