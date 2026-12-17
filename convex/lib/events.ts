import type { LoanStatus } from "./policy";

export type LoanEventType =
  | "loan.requested"
  | "loan.approved"
  | "loan.declined"
  | "loan.cancelled"
  | "loan.returned";

export const EVENT_FOR_STATUS: Record<LoanStatus, LoanEventType> = {
  pending: "loan.requested",
  approved: "loan.approved",
  declined: "loan.declined",
  cancelled: "loan.cancelled",
  returned: "loan.returned",
};

/** Who needs to hear about each change: the person who did not cause it. */
export function recipientRole(status: LoanStatus): "owner" | "borrower" {
  return status === "pending" || status === "cancelled" ? "owner" : "borrower";
}

/** A loan reaches each status at most once, so this is a natural idempotency key. */
export function loanEventId(loanId: string, status: LoanStatus): string {
  return `loan:${loanId}:${status}`;
}

export type LoanEventPayload = {
  eventId: string;
  type: LoanEventType;
  occurredAt: string;
  loan: { id: string; startDate: string; endDate: string };
  tool: { name: string };
  recipient: { userId: string; displayName: string; email: string | null };
  counterparty: { displayName: string };
  link: string;
};

/**
 * Builds the webhook body. This is the only place that decides what leaves
 * Convex: first names, one email (the recipient's), the tool name and dates.
 * No descriptions, messages, roles, Clerk ids or the counterparty's email.
 */
export function buildLoanEventPayload(input: {
  eventId: string;
  status: LoanStatus;
  occurredAtMs: number;
  loan: { id: string; startDate: string; endDate: string };
  toolName: string;
  recipient: { id: string; displayName: string; email?: string };
  counterpartyName: string;
  appUrl: string;
}): LoanEventPayload {
  const role = recipientRole(input.status);
  return {
    eventId: input.eventId,
    type: EVENT_FOR_STATUS[input.status],
    occurredAt: new Date(input.occurredAtMs).toISOString(),
    loan: input.loan,
    tool: { name: input.toolName },
    recipient: {
      userId: input.recipient.id,
      displayName: input.recipient.displayName,
      email: input.recipient.email ?? null,
    },
    counterparty: { displayName: input.counterpartyName },
    link: `${input.appUrl.replace(/\/$/, "")}${role === "owner" ? "/my/incoming" : "/my/requests"}`,
  };
}
