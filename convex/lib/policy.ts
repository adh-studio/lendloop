/**
 * Pure authorization rules. Every mutation calls these before touching data,
 * so the rules live in one place and are unit tested without a database.
 * The UI may hide buttons, but it is never the thing enforcing access.
 */

export type Role = "admin" | "user";
export type LoanStatus = "pending" | "approved" | "declined" | "cancelled" | "returned";

export type Actor = { _id: string; role: Role };
export type ToolRef = { ownerId: string };
export type LoanRef = { ownerId: string; borrowerId: string; status: LoanStatus };

export const isAdmin = (actor: Actor) => actor.role === "admin";

/** Only the owner edits a listing. Admins moderate through removeTool, not edits. */
export const canEditTool = (actor: Actor, tool: ToolRef) => tool.ownerId === actor._id;

/** Owners can delete their own listing; admins can remove any listing. */
export const canRemoveTool = (actor: Actor, tool: ToolRef) =>
  tool.ownerId === actor._id || isAdmin(actor);

export const canRequestTool = (actor: Actor, tool: ToolRef) => tool.ownerId !== actor._id;

/** Approve or decline: the lender only, and only while the request is pending. */
export const canDecideLoan = (actor: Actor, loan: LoanRef) =>
  loan.ownerId === actor._id && loan.status === "pending";

/** The borrower can withdraw a request until it has been decided. */
export const canCancelLoan = (actor: Actor, loan: LoanRef) =>
  loan.borrowerId === actor._id && loan.status === "pending";

/** The lender confirms the tool came back. */
export const canMarkReturned = (actor: Actor, loan: LoanRef) =>
  loan.ownerId === actor._id && loan.status === "approved";

export const canViewLoan = (actor: Actor, loan: LoanRef) =>
  isAdmin(actor) || loan.ownerId === actor._id || loan.borrowerId === actor._id;

/** Allowed status transitions, independent of who performs them. */
const TRANSITIONS: Record<LoanStatus, LoanStatus[]> = {
  pending: ["approved", "declined", "cancelled"],
  approved: ["returned"],
  declined: [],
  cancelled: [],
  returned: [],
};

export const canTransition = (from: LoanStatus, to: LoanStatus) => TRANSITIONS[from].includes(to);
