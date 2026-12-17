import { describe, expect, it } from "vitest";
import { buildLoanEventPayload, loanEventId, recipientRole } from "@/convex/lib/events";
import { CLAIM_LEASE_MS, decideWrite } from "@/convex/lib/idempotency";
import { backoffMs, isRetryableStatus, MAX_DELIVERY_ATTEMPTS } from "@/convex/lib/retry";
import { activityLabel, timeAgo } from "@/lib/format";

describe("idempotent write-backs", () => {
  const now = 1_000_000_000;
  it("first claim inserts and proceeds", () => expect(decideWrite(null, "processing", now)).toEqual({ action: "insert", proceed: true }));
  it("a sent reminder is never re-sent or overwritten", () => {
    const sent = { status: "sent" as const, updatedAt: now - 1 };
    expect(decideWrite(sent, "processing", now)).toMatchObject({ action: "noop", proceed: false, reason: "already_sent" });
    expect(decideWrite(sent, "failed", now)).toMatchObject({ action: "noop" });
    expect(decideWrite(sent, "sent", now)).toMatchObject({ action: "noop" });
  });
  it("a concurrent claim is blocked while the lease is active", () => {
    expect(decideWrite({ status: "processing", updatedAt: now - 1000 }, "processing", now)).toMatchObject({ reason: "in_progress" });
  });
  it("an abandoned claim can be taken over", () => {
    expect(decideWrite({ status: "processing", updatedAt: now - CLAIM_LEASE_MS - 1 }, "processing", now)).toEqual({
      action: "update",
      proceed: true,
    });
  });
  it("a failed attempt can be retried", () => {
    expect(decideWrite({ status: "failed", updatedAt: now }, "processing", now)).toEqual({ action: "update", proceed: true });
  });
});

describe("webhook payload (data minimization)", () => {
  const payload = buildLoanEventPayload({
    eventId: loanEventId("loan1", "pending"),
    status: "pending",
    occurredAtMs: Date.UTC(2026, 11, 17),
    loan: { id: "loan1", startDate: "2026-12-20", endDate: "2026-12-21" },
    toolName: "Drill",
    recipient: { id: "owner1", displayName: "Ana", email: "ana@example.com" },
    counterpartyName: "Ben",
    appUrl: "https://lendloop.example/",
  });

  it("routes requests to the owner and decisions to the borrower", () => {
    expect(recipientRole("pending")).toBe("owner");
    expect(recipientRole("cancelled")).toBe("owner");
    expect(recipientRole("approved")).toBe("borrower");
    expect(recipientRole("declined")).toBe("borrower");
    expect(payload.link).toBe("https://lendloop.example/my/incoming");
  });

  it("contains exactly the allowed fields", () => {
    expect(Object.keys(payload).sort()).toEqual(
      ["counterparty", "eventId", "link", "loan", "occurredAt", "recipient", "tool", "type"].sort(),
    );
    expect(Object.keys(payload.counterparty)).toEqual(["displayName"]);
    expect(JSON.stringify(payload)).not.toMatch(/description|message|tokenIdentifier|role/);
  });

  it("uses a stable event id per loan status", () => {
    expect(payload.eventId).toBe("loan:loan1:pending");
    expect(payload.type).toBe("loan.requested");
  });
});

describe("delivery retries", () => {
  it("backs off exponentially with a cap", () => {
    expect(backoffMs(1)).toBe(15_000);
    expect(backoffMs(2)).toBe(30_000);
    expect(backoffMs(20)).toBe(30 * 60_000);
    expect(MAX_DELIVERY_ATTEMPTS).toBeGreaterThan(1);
  });
  it("does not retry client errors", () => {
    expect(isRetryableStatus(500)).toBe(true);
    expect(isRetryableStatus(503)).toBe(true);
    expect(isRetryableStatus(429)).toBe(true);
    expect(isRetryableStatus(401)).toBe(false);
    expect(isRetryableStatus(404)).toBe(false);
  });
});

describe("activity labels", () => {
  const now = Date.UTC(2026, 11, 17, 12);
  it("formats relative times", () => {
    expect(timeAgo(now - 30_000, now)).toBe("just now");
    expect(timeAgo(now - 5 * 60_000, now)).toBe("5 min ago");
    expect(timeAgo(now - 2 * 86_400_000, now)).toBe("2 days ago");
  });
  it("says 'Reminder sent 2 days ago'", () => {
    expect(activityLabel({ kind: "overdue_reminder", status: "sent", at: now - 2 * 86_400_000 }, now)).toBe(
      "Reminder sent 2 days ago",
    );
  });
});
