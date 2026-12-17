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

export type ActivityItem = {
  kind: "request_notification" | "overdue_reminder";
  status: "processing" | "sent" | "failed";
  at: number;
};

export function activityLabel(item: ActivityItem, nowMs: number = Date.now()): string {
  const subject = item.kind === "overdue_reminder" ? "Reminder" : "Notification";
  const when = timeAgo(item.at, nowMs);
  switch (item.status) {
    case "sent":
      return `${subject} sent ${when}`;
    case "failed":
      return `${subject} failed ${when}`;
    default:
      return `${subject} in progress (${when})`;
  }
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
