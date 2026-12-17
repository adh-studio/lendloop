import { describe, expect, it } from "vitest";
import { computeAvailability } from "@/convex/lib/availability";
import {
  findOverlap,
  isIsoDate,
  occupiedRange,
  rangesOverlap,
  UNTIL_RETURNED,
  validateRequestedRange,
} from "@/convex/lib/dates";

const r = (startDate: string, endDate: string) => ({ startDate, endDate });

describe("rangesOverlap (inclusive)", () => {
  it.each([
    [r("2026-12-01", "2026-12-05"), r("2026-12-05", "2026-12-08"), true], // shared end day
    [r("2026-12-01", "2026-12-05"), r("2026-12-06", "2026-12-08"), false], // back to back
    [r("2026-12-01", "2026-12-10"), r("2026-12-03", "2026-12-04"), true], // contained
    [r("2026-12-03", "2026-12-04"), r("2026-12-01", "2026-12-10"), true], // containing
    [r("2026-12-01", "2026-12-01"), r("2026-12-01", "2026-12-01"), true], // same single day
    [r("2026-11-28", "2026-12-02"), r("2026-12-01", "2026-12-03"), true], // across months
    [r("2026-12-10", "2026-12-12"), r("2026-12-01", "2026-12-03"), false],
  ])("%o vs %o -> %s", (a, b, expected) => {
    expect(rangesOverlap(a, b)).toBe(expected);
    expect(rangesOverlap(b, a)).toBe(expected);
  });

  it("findOverlap returns the conflicting loan", () => {
    const loans = [r("2026-12-01", "2026-12-02"), r("2026-12-10", "2026-12-12")];
    expect(findOverlap(r("2026-12-11", "2026-12-15"), loans)).toEqual(loans[1]);
    expect(findOverlap(r("2026-12-03", "2026-12-09"), loans)).toBeUndefined();
  });
});

describe("occupiedRange", () => {
  const today = "2026-12-17";
  it("keeps current and future loans as they are", () => {
    expect(occupiedRange(r("2026-12-15", "2026-12-20"), today)).toEqual(r("2026-12-15", "2026-12-20"));
  });
  it("extends an overdue, unreturned loan until it is returned", () => {
    const overdue = occupiedRange(r("2026-12-01", "2026-12-10"), today);
    expect(overdue.endDate).toBe(UNTIL_RETURNED);
    expect(rangesOverlap(overdue, r("2026-12-18", "2026-12-20"))).toBe(true);
  });
});

describe("validateRequestedRange", () => {
  const today = "2026-12-17";
  it("accepts a normal range", () => expect(validateRequestedRange(r("2026-12-17", "2026-12-20"), today)).toBeNull());
  it("rejects invalid dates", () => expect(validateRequestedRange(r("2026-02-30", "2026-03-01"), today)).toMatch(/valid/));
  it("rejects past starts", () => expect(validateRequestedRange(r("2026-12-16", "2026-12-20"), today)).toMatch(/past/));
  it("rejects reversed ranges", () => expect(validateRequestedRange(r("2026-12-20", "2026-12-18"), today)).toMatch(/after/));
  it("rejects loans over 30 days", () =>
    expect(validateRequestedRange(r("2026-12-17", "2027-01-16"), today)).toMatch(/30 days/));
  it("allows exactly 30 days", () => expect(validateRequestedRange(r("2026-12-17", "2027-01-15"), today)).toBeNull());
  it("isIsoDate is strict", () => {
    expect(isIsoDate("2026-12-17")).toBe(true);
    expect(isIsoDate("2026-12-7")).toBe(false);
    expect(isIsoDate("2026-13-01")).toBe(false);
  });
});

describe("computeAvailability", () => {
  const today = "2026-12-17";
  it("is available with no loans", () => expect(computeAvailability([], today)).toEqual({ state: "available" }));
  it("is on loan when an approved loan has started", () =>
    expect(computeAvailability([r("2026-12-15", "2026-12-20")], today)).toEqual({
      state: "on_loan",
      until: "2026-12-20",
      overdue: false,
    }));
  it("flags overdue loans", () =>
    expect(computeAvailability([r("2026-12-01", "2026-12-10")], today)).toMatchObject({ overdue: true }));
  it("shows the next booking", () =>
    expect(computeAvailability([r("2026-12-25", "2026-12-26"), r("2026-12-20", "2026-12-21")], today)).toEqual({
      state: "available",
      nextBooking: r("2026-12-20", "2026-12-21"),
    }));
});
