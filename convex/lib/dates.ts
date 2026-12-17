/**
 * Loan dates are calendar days stored as ISO strings ("YYYY-MM-DD").
 * ISO dates compare correctly as plain strings, which keeps the logic simple
 * and avoids timezone drift. Both ends of a range are inclusive.
 */

export const MAX_LOAN_DAYS = 30;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

export type DateRange = { startDate: string; endDate: string };

export function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function assertIsoDate(value: string): void {
  if (!isIsoDate(value)) throw new Error(`Invalid date: ${value}`);
}

export function todayIso(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / DAY_MS);
}

/** Inclusive overlap: [a.start, a.end] and [b.start, b.end] share at least one day. */
export function rangesOverlap(a: DateRange, b: DateRange): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

/**
 * An approved loan whose end date has passed is still occupying the tool
 * until the lender marks it returned, so it blocks every later date too.
 */
export const UNTIL_RETURNED = "9999-12-31";

export function occupiedRange(loan: DateRange, today: string): DateRange {
  return loan.endDate < today ? { startDate: loan.startDate, endDate: UNTIL_RETURNED } : loan;
}

export function findOverlap<T extends DateRange>(range: DateRange, others: T[]): T | undefined {
  return others.find((other) => rangesOverlap(range, other));
}

/** Returns an error message, or null when the requested range is acceptable. */
export function validateRequestedRange(range: DateRange, today: string): string | null {
  if (!isIsoDate(range.startDate) || !isIsoDate(range.endDate)) {
    return "Dates must be valid calendar days (YYYY-MM-DD).";
  }
  if (range.startDate < today) return "The start date cannot be in the past.";
  if (range.endDate < range.startDate) return "The end date must be on or after the start date.";
  if (daysBetween(range.startDate, range.endDate) + 1 > MAX_LOAN_DAYS) {
    return `Loans are limited to ${MAX_LOAN_DAYS} days.`;
  }
  return null;
}
