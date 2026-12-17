import type { DateRange } from "./dates";

export type Availability =
  | { state: "available"; nextBooking?: DateRange }
  | { state: "on_loan"; until: string; overdue: boolean };

/**
 * Derives a tool's availability from its approved (not yet returned) loans.
 * A loan that started on or before today counts as "on loan" until the
 * lender marks it returned, even past its end date (then it is overdue).
 */
export function computeAvailability(approved: DateRange[], today: string): Availability {
  const active = approved.find((loan) => loan.startDate <= today);
  if (active) {
    return { state: "on_loan", until: active.endDate, overdue: active.endDate < today };
  }
  const upcoming = approved
    .filter((loan) => loan.startDate > today)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  return upcoming
    ? { state: "available", nextBooking: { startDate: upcoming.startDate, endDate: upcoming.endDate } }
    : { state: "available" };
}
