import { describe, expect, it } from "vitest";
import {
  canCancelLoan,
  canDecideLoan,
  canEditTool,
  canMarkReturned,
  canRemoveTool,
  canRequestTool,
  canTransition,
  canViewLoan,
  type LoanStatus,
} from "@/convex/lib/policy";

const owner = { _id: "u_owner", role: "user" as const };
const borrower = { _id: "u_borrower", role: "user" as const };
const stranger = { _id: "u_stranger", role: "user" as const };
const admin = { _id: "u_admin", role: "admin" as const };

const tool = { ownerId: owner._id };
const loan = (status: LoanStatus) => ({ ownerId: owner._id, borrowerId: borrower._id, status });

describe("tool permissions", () => {
  it("only the owner edits", () => {
    expect(canEditTool(owner, tool)).toBe(true);
    expect(canEditTool(stranger, tool)).toBe(false);
    expect(canEditTool(admin, tool)).toBe(false);
  });
  it("owner or admin removes", () => {
    expect(canRemoveTool(owner, tool)).toBe(true);
    expect(canRemoveTool(admin, tool)).toBe(true);
    expect(canRemoveTool(stranger, tool)).toBe(false);
  });
  it("nobody borrows their own tool", () => {
    expect(canRequestTool(owner, tool)).toBe(false);
    expect(canRequestTool(borrower, tool)).toBe(true);
  });
});

describe("loan permissions", () => {
  it("only the lender decides, only while pending", () => {
    expect(canDecideLoan(owner, loan("pending"))).toBe(true);
    expect(canDecideLoan(borrower, loan("pending"))).toBe(false);
    expect(canDecideLoan(admin, loan("pending"))).toBe(false);
    expect(canDecideLoan(owner, loan("approved"))).toBe(false);
  });
  it("only the borrower cancels a pending request", () => {
    expect(canCancelLoan(borrower, loan("pending"))).toBe(true);
    expect(canCancelLoan(owner, loan("pending"))).toBe(false);
    expect(canCancelLoan(borrower, loan("approved"))).toBe(false);
  });
  it("only the lender marks an approved loan returned", () => {
    expect(canMarkReturned(owner, loan("approved"))).toBe(true);
    expect(canMarkReturned(borrower, loan("approved"))).toBe(false);
    expect(canMarkReturned(owner, loan("pending"))).toBe(false);
  });
  it("participants and admins can view", () => {
    expect(canViewLoan(owner, loan("pending"))).toBe(true);
    expect(canViewLoan(borrower, loan("pending"))).toBe(true);
    expect(canViewLoan(admin, loan("pending"))).toBe(true);
    expect(canViewLoan(stranger, loan("pending"))).toBe(false);
  });
  it("enforces the status machine", () => {
    expect(canTransition("pending", "approved")).toBe(true);
    expect(canTransition("approved", "returned")).toBe(true);
    expect(canTransition("returned", "approved")).toBe(false);
    expect(canTransition("declined", "approved")).toBe(false);
    expect(canTransition("pending", "returned")).toBe(false);
  });
});
