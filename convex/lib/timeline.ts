import { recipientRole } from "./events";
import type { LoanStatus } from "./policy";

/**
 * Per-loan activity, built from the loan itself, its outbox rows and the
 * write-backs n8n sent. Pure so it is unit tested without a database.
 */
export type TimelineItem =
  | { type: "status"; status: LoanStatus; at: number }
  | {
      type: "notification";
      about: LoanStatus;
      audience: "lender" | "borrower";
      state: "queued" | "handed_off" | "processing" | "sent" | "failed" | "not_delivered";
      at: number;
    }
  | { type: "reminder"; state: "processing" | "sent" | "failed"; at: number };

type LoanInput = {
  status: LoanStatus;
  requestedAt: number;
  decidedAt?: number;
  returnedAt?: number;
};

type DeliveryInput = {
  eventId: string;
  loanStatus: LoanStatus;
  status: "pending" | "delivered" | "failed" | "skipped";
  at: number;
};

type EventInput = {
  idempotencyKey: string;
  kind: "request_notification" | "overdue_reminder";
  status: "processing" | "sent" | "failed";
  at: number;
};

const STATUSES: LoanStatus[] = ["pending", "approved", "declined", "cancelled", "returned"];

/** "notify:loan:<id>:<status>" -> the loan status the notification was about. */
export function notifiedStatus(idempotencyKey: string): LoanStatus | null {
  const last = idempotencyKey.split(":").pop() as LoanStatus | undefined;
  return last && STATUSES.includes(last) ? last : null;
}

const audienceFor = (status: LoanStatus) => (recipientRole(status) === "owner" ? "lender" : "borrower");

export function buildTimeline(loan: LoanInput, deliveries: DeliveryInput[], events: EventInput[]): TimelineItem[] {
  const items: TimelineItem[] = [{ type: "status", status: "pending", at: loan.requestedAt }];

  if ((loan.status === "approved" || loan.status === "returned") && loan.decidedAt) {
    items.push({ type: "status", status: "approved", at: loan.decidedAt });
  }
  if ((loan.status === "declined" || loan.status === "cancelled") && loan.decidedAt) {
    items.push({ type: "status", status: loan.status, at: loan.decidedAt });
  }
  if (loan.status === "returned" && loan.returnedAt) {
    items.push({ type: "status", status: "returned", at: loan.returnedAt });
  }

  // n8n write-backs are the most precise source: use them when present.
  const notified = new Set<LoanStatus>();
  for (const event of events) {
    if (event.kind === "overdue_reminder") {
      items.push({ type: "reminder", state: event.status, at: event.at });
      continue;
    }
    const about = notifiedStatus(event.idempotencyKey);
    if (!about) continue;
    notified.add(about);
    items.push({ type: "notification", about, audience: audienceFor(about), state: event.status, at: event.at });
  }

  // Outbox rows n8n has not confirmed yet: show where the event is stuck.
  for (const delivery of deliveries) {
    if (notified.has(delivery.loanStatus)) continue;
    const state =
      delivery.status === "pending" ? "queued" : delivery.status === "delivered" ? "handed_off" : "not_delivered";
    items.push({
      type: "notification",
      about: delivery.loanStatus,
      audience: audienceFor(delivery.loanStatus),
      state,
      at: delivery.at,
    });
  }

  return items.sort((a, b) => a.at - b.at);
}
