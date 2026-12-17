import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { daysBetween } from "./lib/dates";
import { decideWrite } from "./lib/idempotency";
import { automationKind, automationStatus } from "./schema";

/**
 * Everything n8n may read or write goes through these internal functions,
 * reachable only via the signed HTTP routes in http.ts.
 */

export const overdueLoans = internalQuery({
  args: { asOf: v.string() },
  handler: async (ctx, { asOf: today }) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", today))
      .take(500);

    const items = [];
    for (const loan of loans) {
      // One reminder per loan per day: the key makes that rule enforceable.
      const reminderKey = `reminder:${loan._id}:${today}`;
      const existing = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", reminderKey))
        .unique();
      if (existing?.status === "sent") continue;

      const [tool, borrower] = await Promise.all([ctx.db.get(loan.toolId), ctx.db.get(loan.borrowerId)]);
      if (!tool || !borrower) continue;
      // Only what a reminder needs. No owner data, no descriptions.
      items.push({
        loanId: loan._id,
        reminderKey,
        toolName: tool.name,
        endDate: loan.endDate,
        daysOverdue: daysBetween(loan.endDate, today),
        borrower: { displayName: borrower.displayName, email: borrower.email ?? null },
      });
    }
    return { asOf: today, count: items.length, items };
  },
});

export const recordEvent = internalMutation({
  args: {
    idempotencyKey: v.string(),
    loanId: v.string(),
    kind: automationKind,
    status: automationStatus,
    detail: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    if (!loanId || !(await ctx.db.get(loanId))) return { ok: false as const, error: "unknown_loan" };
    if (!args.idempotencyKey.includes(loanId) || args.idempotencyKey.length > 200) {
      return { ok: false as const, error: "bad_idempotency_key" };
    }

    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", args.idempotencyKey))
      .unique();
    const now = Date.now();
    const decision = decideWrite(existing, args.status, now);
    const detail = args.detail?.slice(0, 300);

    if (decision.action === "insert") {
      await ctx.db.insert("automationEvents", {
        idempotencyKey: args.idempotencyKey,
        loanId,
        kind: args.kind,
        status: args.status,
        detail,
        updatedAt: now,
      });
    } else if (decision.action === "update" && existing) {
      await ctx.db.patch(existing._id, { status: args.status, detail, updatedAt: now });
    }
    return { ok: true as const, ...decision };
  },
});

export const recordWorkflowError = internalMutation({
  args: {
    workflow: v.string(),
    node: v.optional(v.string()),
    message: v.string(),
    executionId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const fingerprint = `${args.workflow}:${args.executionId ?? args.message}`.slice(0, 300);
    const existing = await ctx.db
      .query("automationErrors")
      .withIndex("by_fingerprint", (q) => q.eq("fingerprint", fingerprint))
      .unique();
    if (existing) return { ok: true, duplicate: true };
    await ctx.db.insert("automationErrors", {
      workflow: args.workflow.slice(0, 100),
      node: args.node?.slice(0, 100),
      message: args.message.slice(0, 500),
      executionId: args.executionId?.slice(0, 100),
      fingerprint,
    });
    console.error(`[n8n] workflow "${args.workflow}" failed at ${args.node ?? "?"}: ${args.message}`);
    return { ok: true, duplicate: false };
  },
});
