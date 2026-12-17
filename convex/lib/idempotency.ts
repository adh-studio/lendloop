export type WriteStatus = "processing" | "sent" | "failed";
export type Existing = { status: WriteStatus; updatedAt: number } | null;

/** How long a "processing" claim blocks other runs before it is considered abandoned. */
export const CLAIM_LEASE_MS = 10 * 60_000;

export type Decision =
  | { action: "insert"; proceed: true }
  | { action: "update"; proceed: boolean }
  | { action: "noop"; proceed: false; reason: "already_sent" | "in_progress" };

/**
 * Claim-then-confirm protocol used by n8n write-backs:
 *  1. POST status "processing" before sending. proceed=false means another
 *     run already sent (or is sending) this exact reminder, so skip it.
 *  2. POST status "sent" or "failed" after sending.
 * Any number of retries of either step leaves exactly one record, and a
 * reminder that was sent is never marked unsent again.
 */
export function decideWrite(existing: Existing, incoming: WriteStatus, nowMs: number): Decision {
  if (!existing) return { action: "insert", proceed: true };
  if (existing.status === "sent") return { action: "noop", proceed: false, reason: "already_sent" };

  if (incoming === "processing") {
    const leaseActive = existing.status === "processing" && nowMs - existing.updatedAt < CLAIM_LEASE_MS;
    return leaseActive
      ? { action: "noop", proceed: false, reason: "in_progress" }
      : { action: "update", proceed: true };
  }
  return { action: "update", proceed: false };
}
