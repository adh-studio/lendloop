import type { TimelineItem } from "@/convex/lib/timeline";

export type { TimelineItem };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "just now", "5 min ago", "3 hours ago", "2 days ago". */
export function timeAgo(timestampMs: number, nowMs: number = Date.now()): string {
  const diff = Math.max(0, nowMs - timestampMs);
  if (diff < MINUTE) return "just now";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} min ago`;
  if (diff < DAY) {
    const hours = Math.floor(diff / HOUR);
    return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  }
  const days = Math.floor(diff / DAY);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

/** "2026-12-17" -> "Dec 17". Parsed as UTC so the day never shifts. */
export function shortDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function dateRange(startIso: string, endIso: string): string {
  return startIso === endIso ? shortDate(startIso) : `${shortDate(startIso)} to ${shortDate(endIso)}`;
}

/** The user's local calendar day as YYYY-MM-DD. */
export function localTodayIso(now: Date = new Date()): string {
  const offsetMs = now.getTimezoneOffset() * MINUTE;
  return new Date(now.getTime() - offsetMs).toISOString().slice(0, 10);
}


export type TimelineTone = "neutral" | "success" | "pending" | "error";

const NOTIFIED_ABOUT: Record<string, string> = {
  pending: "of the request",
  approved: "of the approval",
  declined: "of the decline",
  cancelled: "of the cancellation",
  returned: "that the return was recorded",
};

/** Human wording for one timeline entry, e.g. "Reminder sent to borrower". */
export function timelineText(item: TimelineItem): { text: string; tone: TimelineTone } {
  if (item.type === "status") {
    const text = {
      pending: "Request sent",
      approved: "Approved by the lender",
      declined: "Declined",
      cancelled: "Cancelled by the borrower",
      returned: "Marked as returned",
    }[item.status];
    return { text, tone: item.status === "declined" || item.status === "cancelled" ? "neutral" : "success" };
  }
  if (item.type === "reminder") {
    if (item.state === "sent") return { text: "Overdue reminder sent to borrower", tone: "success" };
    if (item.state === "failed") return { text: "Overdue reminder failed", tone: "error" };
    return { text: "Sending overdue reminder", tone: "pending" };
  }
  const who = item.audience === "lender" ? "Lender" : "Borrower";
  const about = NOTIFIED_ABOUT[item.about] ?? "";
  switch (item.state) {
    case "sent":
      return { text: `${who} notified ${about}`.trim(), tone: "success" };
    case "processing":
      return { text: `Notifying ${who.toLowerCase()}`, tone: "pending" };
    case "queued":
      return { text: `${who} notification queued`, tone: "pending" };
    case "handed_off":
      return { text: `${who} notification handed to n8n`, tone: "pending" };
    case "failed":
      return { text: `Could not notify ${who.toLowerCase()}`, tone: "error" };
    default:
      return { text: `${who} notification not delivered yet`, tone: "error" };
  }
}

/** "Reminder sent 2 days ago" style sentence used in compact places. */
export function timelineSentence(item: TimelineItem, nowMs: number = Date.now()): string {
  return `${timelineText(item).text} ${timeAgo(item.at, nowMs)}`;
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
