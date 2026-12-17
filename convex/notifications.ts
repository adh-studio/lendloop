import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  env,
  internalAction,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { notFound, requireAdmin } from "./lib/auth";
import { EVENT_FOR_STATUS, buildLoanEventPayload, loanEventId, recipientRole } from "./lib/events";
import { signedHeaders } from "./lib/hmac";
import { MAX_DELIVERY_ATTEMPTS, backoffMs, isRetryableStatus } from "./lib/retry";

const REQUEST_TIMEOUT_MS = 10_000;

/**
 * Transactional outbox: called inside the same mutation that changes the loan,
 * so the event is recorded if and only if the change commits. Delivery happens
 * afterwards in an action, with retries. Enqueuing twice is a no-op.
 */
export async function enqueueLoanEvent(ctx: MutationCtx, loan: Doc<"loans">) {
  const eventId = loanEventId(loan._id, loan.status);
  const existing = await ctx.db
    .query("webhookDeliveries")
    .withIndex("by_event", (q) => q.eq("eventId", eventId))
    .unique();
  if (existing) return;

  const recipientId = recipientRole(loan.status) === "owner" ? loan.ownerId : loan.borrowerId;
  const deliveryId = await ctx.db.insert("webhookDeliveries", {
    eventId,
    eventType: EVENT_FOR_STATUS[loan.status],
    loanStatus: loan.status,
    loanId: loan._id,
    recipientId,
    status: "pending",
    attempts: 0,
  });
  await ctx.scheduler.runAfter(0, internal.notifications.deliver, { deliveryId });
}

export const buildDelivery = internalQuery({
  args: { deliveryId: v.id("webhookDeliveries") },
  handler: async (ctx, { deliveryId }) => {
    const delivery = await ctx.db.get(deliveryId);
    if (!delivery || delivery.status !== "pending") return null;
    const loan = await ctx.db.get(delivery.loanId);
    if (!loan) return null;
    const [tool, owner, borrower] = await Promise.all([
      ctx.db.get(loan.toolId),
      ctx.db.get(loan.ownerId),
      ctx.db.get(loan.borrowerId),
    ]);
    if (!tool || !owner || !borrower) return null;

    const recipient = delivery.recipientId === owner._id ? owner : borrower;
    const counterparty = recipient._id === owner._id ? borrower : owner;
    return buildLoanEventPayload({
      eventId: delivery.eventId,
      status: delivery.loanStatus,
      occurredAtMs: delivery._creationTime,
      loan: { id: loan._id, startDate: loan.startDate, endDate: loan.endDate },
      toolName: tool.name,
      recipient: { id: recipient._id, displayName: recipient.displayName, email: recipient.email },
      counterpartyName: counterparty.displayName,
      appUrl: env.APP_URL ?? "http://localhost:3000",
    });
  },
});

export const deliver = internalAction({
  args: { deliveryId: v.id("webhookDeliveries") },
  handler: async (ctx, { deliveryId }) => {
    const payload = await ctx.runQuery(internal.notifications.buildDelivery, { deliveryId });
    if (!payload) return;

    const url = env.N8N_LOAN_EVENT_WEBHOOK_URL;
    const secret = env.LENDLOOP_TO_N8N_SECRET;
    if (!url || !secret) {
      await ctx.runMutation(internal.notifications.recordAttempt, {
        deliveryId,
        outcome: "skipped",
        error: "N8N_LOAN_EVENT_WEBHOOK_URL or LENDLOOP_TO_N8N_SECRET is not set",
      });
      return;
    }

    const body = JSON.stringify(payload);
    let outcome: "delivered" | "retry" | "failed";
    let error: string | undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { ...(await signedHeaders(secret, body)), "Idempotency-Key": payload.eventId },
        body,
        signal: controller.signal,
      });
      if (res.ok) {
        outcome = "delivered";
      } else {
        error = `n8n responded ${res.status}`;
        outcome = isRetryableStatus(res.status) ? "retry" : "failed";
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      outcome = "retry";
    } finally {
      clearTimeout(timer);
    }

    await ctx.runMutation(internal.notifications.recordAttempt, { deliveryId, outcome, error });
  },
});

export const recordAttempt = internalMutation({
  args: {
    deliveryId: v.id("webhookDeliveries"),
    outcome: v.union(v.literal("delivered"), v.literal("retry"), v.literal("failed"), v.literal("skipped")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, { deliveryId, outcome, error }) => {
    const delivery = await ctx.db.get(deliveryId);
    if (!delivery || delivery.status !== "pending") return;
    const attempts = delivery.attempts + 1;

    if (outcome === "delivered") {
      await ctx.db.patch(deliveryId, { status: "delivered", attempts, deliveredAt: Date.now(), lastError: undefined });
      return;
    }
    if (outcome === "skipped") {
      console.warn(`[outbox] ${delivery.eventId} skipped: ${error}`);
      await ctx.db.patch(deliveryId, { status: "skipped", attempts, lastError: error });
      return;
    }
    if (outcome === "retry" && attempts < MAX_DELIVERY_ATTEMPTS) {
      const delay = backoffMs(attempts);
      console.warn(`[outbox] ${delivery.eventId} attempt ${attempts} failed (${error}), retrying in ${delay}ms`);
      await ctx.db.patch(deliveryId, { attempts, lastError: error });
      await ctx.scheduler.runAfter(delay, internal.notifications.deliver, { deliveryId });
      return;
    }
    // Never silent: logged here and listed on the admin page with a retry button.
    console.error(`[outbox] ${delivery.eventId} failed permanently after ${attempts} attempts: ${error}`);
    await ctx.db.patch(deliveryId, { status: "failed", attempts, lastError: error });
  },
});

/** Admin view of deliveries that need attention. */
export const problems = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const [failed, skipped] = await Promise.all([
      ctx.db.query("webhookDeliveries").withIndex("by_status", (q) => q.eq("status", "failed")).order("desc").take(50),
      ctx.db.query("webhookDeliveries").withIndex("by_status", (q) => q.eq("status", "skipped")).order("desc").take(50),
    ]);
    const errors = await ctx.db.query("automationErrors").order("desc").take(50);
    return {
      deliveries: [...failed, ...skipped].map((d) => ({
        _id: d._id,
        eventId: d.eventId,
        eventType: d.eventType,
        status: d.status,
        attempts: d.attempts,
        lastError: d.lastError,
        createdAt: d._creationTime,
      })),
      workflowErrors: errors.map((e) => ({
        _id: e._id,
        workflow: e.workflow,
        node: e.node,
        message: e.message,
        executionId: e.executionId,
        createdAt: e._creationTime,
      })),
    };
  },
});

export const retryDelivery = mutation({
  args: { deliveryId: v.id("webhookDeliveries") },
  handler: async (ctx, { deliveryId }) => {
    await requireAdmin(ctx);
    const delivery = await ctx.db.get(deliveryId);
    if (!delivery) throw notFound("Delivery");
    if (delivery.status !== "failed" && delivery.status !== "skipped") return;
    await ctx.db.patch(deliveryId, { status: "pending", attempts: 0, lastError: undefined });
    await ctx.scheduler.runAfter(0, internal.notifications.deliver, { deliveryId });
  },
});

/** Admins clear an n8n error once it has been looked at. */
export const dismissWorkflowError = mutation({
  args: { errorId: v.id("automationErrors") },
  handler: async (ctx, { errorId }) => {
    await requireAdmin(ctx);
    const row = await ctx.db.get(errorId);
    if (!row) throw notFound("Error");
    await ctx.db.delete(errorId);
  },
});
