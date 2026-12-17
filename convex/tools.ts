import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { forbidden, invalid, notFound, requireUser } from "./lib/auth";
import { computeAvailability } from "./lib/availability";
import { LIMITS } from "./lib/constants";
import { assertIsoDate, occupiedRange } from "./lib/dates";
import { canEditTool, canRemoveTool } from "./lib/policy";
import { enqueueLoanEvent } from "./notifications";
import { category, condition } from "./schema";

const toolFields = {
  name: v.string(),
  category,
  condition,
  description: v.string(),
};

function cleanToolInput(input: { name: string; description: string }) {
  const name = input.name.trim();
  const description = input.description.trim();
  if (name.length < 2 || name.length > LIMITS.nameMax) {
    throw invalid(`Name must be between 2 and ${LIMITS.nameMax} characters.`);
  }
  if (description.length > LIMITS.descriptionMax) {
    throw invalid(`Description must be at most ${LIMITS.descriptionMax} characters.`);
  }
  return { name, description };
}

async function approvedLoans(ctx: QueryCtx, toolId: Id<"tools">) {
  return ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .take(100);
}

async function withAvailability(ctx: QueryCtx, tool: Doc<"tools">, today: string) {
  const approved = await approvedLoans(ctx, tool._id);
  return {
    availability: computeAvailability(approved, today),
    // Ranges the borrow calendar greys out. Dates only: never who borrowed.
    booked: approved
      .map((loan) => occupiedRange(loan, today))
      .filter((range) => range.endDate >= today)
      .map(({ startDate, endDate }) => ({ startDate, endDate })),
  };
}

/**
 * Public, unauthenticated listing. Returns only name and category: no owner,
 * no description, no availability, nothing that identifies a neighbor.
 */
export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_removed", (q) => q.eq("removed", false))
      .order("desc")
      .take(100);
    return tools.map((tool) => ({ _id: tool._id, name: tool.name, category: tool.category }));
  },
});

/** Signed-in board: all active tools with availability, optionally by category. */
export const list = query({
  args: { today: v.string(), category: v.optional(category) },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    assertIsoDate(args.today);
    const tools = args.category
      ? await ctx.db
          .query("tools")
          .withIndex("by_removed_category", (q) =>
            q.eq("removed", false).eq("category", args.category!),
          )
          .order("desc")
          .take(200)
      : await ctx.db
          .query("tools")
          .withIndex("by_removed", (q) => q.eq("removed", false))
          .order("desc")
          .take(200);

    return Promise.all(
      tools.map(async (tool) => {
        const [owner, slots, pending] = await Promise.all([
          ctx.db.get(tool.ownerId),
          withAvailability(ctx, tool, args.today),
          ctx.db
            .query("loans")
            .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", "pending"))
            .take(50),
        ]);
        return {
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          isMine: tool.ownerId === me._id,
          owner: { displayName: owner?.displayName ?? "Neighbor", trustedLender: !!owner?.trustedLender },
          ...slots,
          // The viewer's own pending requests, so the UI can say "you already asked".
          myPending: pending
            .filter((loan) => loan.borrowerId === me._id)
            .map(({ startDate, endDate }) => ({ startDate, endDate })),
        };
      }),
    );
  },
});

export const mine = query({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const me = await requireUser(ctx);
    assertIsoDate(today);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .take(200);
    return Promise.all(
      tools
        .filter((tool) => !tool.removed)
        .map(async (tool) => ({
          _id: tool._id,
          name: tool.name,
          category: tool.category,
          condition: tool.condition,
          description: tool.description,
          ...(await withAvailability(ctx, tool, today)),
          pendingRequests: (
            await ctx.db
              .query("loans")
              .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", "pending"))
              .take(50)
          ).length,
        })),
    );
  },
});

export const create = mutation({
  args: toolFields,
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const { name, description } = cleanToolInput(args);
    return ctx.db.insert("tools", {
      ownerId: me._id,
      name,
      description,
      category: args.category,
      condition: args.condition,
      removed: false,
    });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, { toolId, ...args }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removed) throw notFound("Tool");
    if (!canEditTool(me, tool)) throw forbidden();
    const { name, description } = cleanToolInput(args);
    await ctx.db.patch(toolId, { name, description, category: args.category, condition: args.condition });
  },
});

/**
 * Owners delete their own listing; admins can remove any listing.
 * Soft delete keeps loan history intact. Pending requests are declined so
 * borrowers are notified. A tool with an approved loan (current or upcoming)
 * cannot be removed until that loan is returned, so no loan is orphaned.
 */
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.removed) throw notFound("Tool");
    if (!canRemoveTool(me, tool)) throw forbidden();

    const approved = await approvedLoans(ctx, toolId);
    if (approved.length > 0) {
      throw invalid("This tool has an approved loan. Wait until it is returned before removing it.");
    }
    await declinePendingRequests(ctx, toolId);
    await ctx.db.patch(toolId, { removed: true, removedBy: me._id });
  },
});

async function declinePendingRequests(ctx: MutationCtx, toolId: Id<"tools">) {
  const pending = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
    .take(200);
  for (const loan of pending) {
    await ctx.db.patch(loan._id, { status: "declined", decidedAt: Date.now() });
    await enqueueLoanEvent(ctx, { ...loan, status: "declined" });
  }
}
