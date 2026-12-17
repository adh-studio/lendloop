import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { forbidden, getCurrentUser, invalid, notFound, requireAdmin, requireUser } from "./lib/auth";
import { LIMITS } from "./lib/constants";
import { assertIsoDate, daysBetween, findOverlap, occupiedRange, todayIso, validateRequestedRange } from "./lib/dates";
import {
  canCancelLoan,
  canDecideLoan,
  canMarkReturned,
  canRequestTool,
  canTransition,
  type LoanStatus,
} from "./lib/policy";
import { enqueueLoanEvent } from "./notifications";
import { buildTimeline } from "./lib/timeline";

const MAX_OPEN_REQUESTS_PER_USER = 10;

async function loansForTool(ctx: QueryCtx, toolId: Id<"tools">, status: LoanStatus) {
  return ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", status))
    .take(200);
}

/** Approved loans for a tool as the ranges they really occupy (overdue = until returned). */
async function occupied(ctx: QueryCtx, toolId: Id<"tools">) {
  const today = todayIso();
  return (await loansForTool(ctx, toolId, "approved")).map((loan) => occupiedRange(loan, today));
}

async function loadLoan(ctx: MutationCtx, loanId: Id<"loans">) {
  const loan = await ctx.db.get(loanId);
  if (!loan) throw notFound("Request");
  return loan;
}

/** Single write path for status changes: checks the transition, patches, enqueues the event. */
async function transition(
  ctx: MutationCtx,
  loan: Doc<"loans">,
  to: LoanStatus,
  extra: Partial<Doc<"loans">> = {},
) {
  if (!canTransition(loan.status, to)) {
    throw invalid(`A ${loan.status} request cannot become ${to}.`);
  }
  await ctx.db.patch(loan._id, { status: to, ...extra });
  await enqueueLoanEvent(ctx, { ...loan, ...extra, status: to });
}

export const request = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    message: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(args.toolId);
    if (!tool || tool.removed) throw notFound("Tool");
    if (!canRequestTool(me, tool)) throw invalid("You cannot borrow your own tool.");

    const range = { startDate: args.startDate, endDate: args.endDate };
    // "Today" for the earliest timezone (UTC-12), so a neighbor's local today is never "the past".
    const rangeError = validateRequestedRange(range, todayIso(Date.now() - 12 * 60 * 60 * 1000));
    if (rangeError) throw invalid(rangeError);

    const message = args.message?.trim() || undefined;
    if (message && message.length > LIMITS.messageMax) {
      throw invalid(`Message must be at most ${LIMITS.messageMax} characters.`);
    }

    if (findOverlap(range, await occupied(ctx, tool._id))) {
      throw invalid("Those dates overlap an approved loan, or the tool has not been returned yet.");
    }
    const myPending = (await loansForTool(ctx, tool._id, "pending")).filter(
      (loan) => loan.borrowerId === me._id,
    );
    if (findOverlap(range, myPending)) {
      throw invalid("You already have a pending request for these dates.");
    }

    const open = await ctx.db
      .query("loans")
      .withIndex("by_borrower_status", (q) => q.eq("borrowerId", me._id).eq("status", "pending"))
      .take(MAX_OPEN_REQUESTS_PER_USER);
    if (open.length >= MAX_OPEN_REQUESTS_PER_USER) {
      throw invalid("You have too many pending requests. Wait for some answers first.");
    }

    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      ownerId: tool.ownerId,
      borrowerId: me._id,
      ...range,
      message,
      status: "pending",
    });
    await enqueueLoanEvent(ctx, (await ctx.db.get(loanId))!);
    return loanId;
  },
});

export const approve = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await loadLoan(ctx, loanId);
    if (!canDecideLoan(me, loan)) throw forbidden();

    // Re-check at approval time: another request may have been approved since.
    if (findOverlap(loan, await occupied(ctx, loan.toolId))) {
      throw invalid("These dates overlap another loan, or the tool has not come back yet. Decline or wait.");
    }
    await transition(ctx, loan, "approved", { decidedAt: Date.now() });

    // Requests that can no longer be honored are declined right away, so
    // nobody waits on an answer that can only be no.
    const conflicting = (await loansForTool(ctx, loan.toolId, "pending")).filter(
      (other) => other._id !== loan._id && findOverlap(loan, [other]),
    );
    for (const other of conflicting) {
      await transition(ctx, other, "declined", { decidedAt: Date.now() });
    }
  },
});

export const decline = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await loadLoan(ctx, loanId);
    if (!canDecideLoan(me, loan)) throw forbidden();
    await transition(ctx, loan, "declined", { decidedAt: Date.now() });
  },
});

export const cancel = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await loadLoan(ctx, loanId);
    if (!canCancelLoan(me, loan)) throw forbidden();
    await transition(ctx, loan, "cancelled", { decidedAt: Date.now() });
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await loadLoan(ctx, loanId);
    if (!canMarkReturned(me, loan)) throw forbidden();
    await transition(ctx, loan, "returned", { returnedAt: Date.now() });
  },
});

/** Shapes a loan for the UI with names and its automation timeline. */
async function present(ctx: QueryCtx, loan: Doc<"loans">, viewerId: Id<"users">, today: string) {
  const [tool, owner, borrower, events, deliveries] = await Promise.all([
    ctx.db.get(loan.toolId),
    ctx.db.get(loan.ownerId),
    ctx.db.get(loan.borrowerId),
    ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .order("desc")
      .take(20),
    ctx.db
      .query("webhookDeliveries")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .take(10),
  ]);
  const requestedAt = loan.requestedAt ?? loan._creationTime;
  return {
    _id: loan._id,
    toolName: tool?.name ?? "Removed tool",
    toolCategory: tool?.category,
    toolRemoved: !tool || tool.removed,
    startDate: loan.startDate,
    endDate: loan.endDate,
    status: loan.status,
    message: loan.message,
    createdAt: requestedAt,
    overdue: loan.status === "approved" && loan.endDate < today,
    daysOverdue: loan.status === "approved" && loan.endDate < today ? daysBetween(loan.endDate, today) : 0,
    owner: { displayName: owner?.displayName ?? "Neighbor", trustedLender: !!owner?.trustedLender },
    borrower: { displayName: borrower?.displayName ?? "Neighbor" },
    isOwner: viewerId === loan.ownerId,
    isBorrower: viewerId === loan.borrowerId,
    timeline: buildTimeline(
      { status: loan.status, requestedAt, decidedAt: loan.decidedAt, returnedAt: loan.returnedAt },
      deliveries.map((d) => ({ eventId: d.eventId, loanStatus: d.loanStatus, status: d.status, at: d._creationTime })),
      events.map((e) => ({ idempotencyKey: e.idempotencyKey, kind: e.kind, status: e.status, at: e.updatedAt })),
    ),
  };
}

// Queries take `today` from the client instead of calling Date.now(), which
// keeps them deterministic and cacheable.
const todayArg = { today: v.string() };

export const myRequests = query({
  args: todayArg,
  handler: async (ctx, { today }) => {
    assertIsoDate(today);
    const me = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .order("desc")
      .take(100);
    return Promise.all(loans.map((loan) => present(ctx, loan, me._id, today)));
  },
});

export const incoming = query({
  args: todayArg,
  handler: async (ctx, { today }) => {
    assertIsoDate(today);
    const me = await requireUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .take(100);
    return Promise.all(loans.map((loan) => present(ctx, loan, me._id, today)));
  },
});

export const listAll = query({
  args: todayArg,
  handler: async (ctx, { today }) => {
    assertIsoDate(today);
    const admin = await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(200);
    return Promise.all(loans.map((loan) => present(ctx, loan, admin._id, today)));
  },
});

/**
 * Small numbers for the navigation badges. Capped reads: a badge shows "99+"
 * past the cap, so an exact count is never needed here.
 */
export const navCounts = query({
  args: {},
  handler: async (ctx) => {
    const me = await getCurrentUser(ctx);
    if (!me) return { incomingPending: 0, myPending: 0 };
    const [incoming, mine] = await Promise.all([
      ctx.db
        .query("loans")
        .withIndex("by_owner_status", (q) => q.eq("ownerId", me._id).eq("status", "pending"))
        .take(100),
      ctx.db
        .query("loans")
        .withIndex("by_borrower_status", (q) => q.eq("borrowerId", me._id).eq("status", "pending"))
        .take(100),
    ]);
    return { incomingPending: incoming.length, myPending: mine.length };
  },
});
