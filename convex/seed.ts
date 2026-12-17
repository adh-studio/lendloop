import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import type { Category, Condition } from "./lib/constants";
import { loanEventId } from "./lib/events";
import type { LoanStatus } from "./lib/policy";

/**
 * Demo data for local testing. Internal only, run from the CLI:
 *   npx convex run seed:demo    adds the demo neighborhood if it is missing
 *   npx convex run seed:reset   wipes every tool, loan and automation row,
 *                               removes demo users and Clerk test users
 *                               (+clerk_test emails), then reseeds
 * Real Clerk users (and their roles) are kept by reset; only their tools and
 * loans go, because every tool and loan is wiped.
 */

const DAY_MS = 86_400_000;
const WIPED_TABLES = ["webhookDeliveries", "automationEvents", "automationErrors", "loans", "tools"] as const;

const isDemoUser = (user: Doc<"users">) => user.tokenIdentifier.startsWith("demo|");
const isE2eUser = (user: Doc<"users">) => !!user.email && user.email.includes("+clerk_test");

export const reset = internalMutation({
  args: {
    // Used by the screenshot script: keep the Clerk test users and give one of
    // them the "your own listing" demo instead of the first real admin.
    keepTestUsers: v.optional(v.boolean()),
    demoFor: v.optional(v.string()),
  },
  handler: async (ctx, { keepTestUsers, demoFor }) => {
    const deleted: Record<string, number> = {};
    for (const table of WIPED_TABLES) {
      const rows = await ctx.db.query(table).take(4000);
      for (const row of rows) await ctx.db.delete(table, row._id);
      deleted[table] = rows.length;
    }
    const users = await ctx.db.query("users").take(1000);
    let removedUsers = 0;
    for (const user of users) {
      if (isDemoUser(user) || (!keepTestUsers && isE2eUser(user))) {
        await ctx.db.delete("users", user._id);
        removedUsers++;
      }
    }
    deleted.users = removedUsers;
    const seeded = await seedNeighborhood(ctx, demoFor);
    return { deleted, seeded };
  },
});

export const demo = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", "demo|ana"))
      .unique();
    if (existing) return { seeded: false };
    return { seeded: await seedNeighborhood(ctx) };
  },
});

async function seedNeighborhood(ctx: MutationCtx, demoFor?: string) {
  const now = Date.now();
  const day = (offset: number) => new Date(now + offset * DAY_MS).toISOString().slice(0, 10);
  const ago = (days: number, hours = 0) => now - days * DAY_MS - hours * 3_600_000;

  const user = (key: string, displayName: string, trustedLender = false) =>
    ctx.db.insert("users", {
      tokenIdentifier: `demo|${key}`,
      displayName,
      email: `${key}@example.com`,
      role: "user",
      trustedLender,
    });
  const ana = await user("ana", "Ana", true);
  const ben = await user("ben", "Ben");
  const chloe = await user("chloe", "Chloe", true);
  const david = await user("david", "David");
  const emma = await user("emma", "Emma");

  const tool = (ownerId: Id<"users">, name: string, category: Category, condition: Condition, description: string) =>
    ctx.db.insert("tools", { ownerId, name, category, condition, description, removed: false });

  const drill = await tool(ana, "Cordless drill", "power tools", "good", "18V, two batteries and a box of bits.");
  const hedge = await tool(ana, "Hedge trimmer", "garden", "like new", "Electric, 60 cm blade, 20 m cable.");
  const tent = await tool(ben, "4-person tent", "camping", "good", "Pops up in ten minutes. Stakes and footprint included.");
  const tileCutter = await tool(ben, "Tile cutter", "hand tools", "fair", "Manual, cuts up to 60 cm. Spare wheel in the case.");
  const mixer = await tool(chloe, "Stand mixer", "kitchen", "like new", "Dough hook, whisk and paddle.");
  await tool(chloe, "Badminton set", "sports", "good", "Four rackets, net and a tube of shuttlecocks.");
  const ladder = await tool(david, "Extension ladder 6 m", "hand tools", "good", "Aluminium, two sections, stabilizer bar.");
  await tool(david, "Pressure washer", "cleaning", "good", "130 bar, patio brush and 8 m hose.");
  const kayak = await tool(emma, "Inflatable kayak", "sports", "good", "Two seats, paddles and pump included.");
  const carpet = await tool(emma, "Carpet cleaner", "cleaning", "worn", "Works well, a bit loud. Bring your own shampoo.");
  await tool(emma, "Lawn mower", "garden", "fair", "Petrol, 46 cm cut, grass box included.");

  type LoanSeed = {
    toolId: Id<"tools">;
    ownerId: Id<"users">;
    borrowerId: Id<"users">;
    start: number;
    end: number;
    status: LoanStatus;
    requestedDaysAgo: number;
    message?: string;
  };

  async function loan(seed: LoanSeed) {
    const requestedAt = ago(seed.requestedDaysAgo, 2);
    const decidedAt = seed.status === "pending" ? undefined : requestedAt + 3 * 3_600_000;
    const id = await ctx.db.insert("loans", {
      toolId: seed.toolId,
      ownerId: seed.ownerId,
      borrowerId: seed.borrowerId,
      startDate: day(seed.start),
      endDate: day(seed.end),
      status: seed.status,
      message: seed.message,
      requestedAt,
      decidedAt,
      returnedAt: seed.status === "returned" ? ago(Math.max(0, -seed.end - 1)) : undefined,
    });
    // What n8n would have written back: the lender heard about the request,
    // the borrower about the decision.
    await notified(id, "pending", requestedAt + 60_000);
    if (decidedAt && seed.status !== "returned") await notified(id, seed.status, decidedAt + 60_000);
    if (seed.status === "returned") {
      await notified(id, "approved", (decidedAt ?? requestedAt) + 60_000);
      await notified(id, "returned", ago(Math.max(0, -seed.end - 1)) + 60_000);
    }
    return id;
  }

  async function notified(loanId: Id<"loans">, status: LoanStatus, at: number) {
    await ctx.db.insert("automationEvents", {
      idempotencyKey: `notify:${loanEventId(loanId, status)}`,
      loanId,
      kind: "request_notification",
      status: "sent",
      detail: "mock-log",
      updatedAt: at,
    });
  }

  // Overdue: due two days ago, still out. Yesterday's reminder went out, so
  // today's run of the reminder workflow has exactly one loan to remind.
  const overdue = await loan({
    toolId: drill,
    ownerId: ana,
    borrowerId: ben,
    start: -6,
    end: -2,
    status: "approved",
    requestedDaysAgo: 8,
    message: "Putting up shelves in the kids' room.",
  });
  await ctx.db.insert("automationEvents", {
    idempotencyKey: `reminder:${overdue}:${day(-1)}`,
    loanId: overdue,
    kind: "overdue_reminder",
    status: "sent",
    detail: "mock-log",
    updatedAt: ago(1, 3),
  });

  await loan({ toolId: tent, ownerId: ben, borrowerId: chloe, start: 3, end: 5, status: "pending", requestedDaysAgo: 0, message: "For a weekend at the lake." });
  await loan({ toolId: kayak, ownerId: emma, borrowerId: ana, start: 3, end: 4, status: "pending", requestedDaysAgo: 1 });
  await loan({ toolId: ladder, ownerId: david, borrowerId: emma, start: -1, end: 2, status: "approved", requestedDaysAgo: 4, message: "Gutters before the rain." });
  await loan({ toolId: tileCutter, ownerId: ben, borrowerId: ana, start: 7, end: 9, status: "approved", requestedDaysAgo: 2 });
  await loan({ toolId: mixer, ownerId: chloe, borrowerId: david, start: -12, end: -10, status: "returned", requestedDaysAgo: 14, message: "Birthday cake duty." });
  await loan({ toolId: hedge, ownerId: ana, borrowerId: david, start: 1, end: 2, status: "declined", requestedDaysAgo: 3 });
  await loan({ toolId: carpet, ownerId: emma, borrowerId: ben, start: 2, end: 2, status: "cancelled", requestedDaysAgo: 5 });

  // Give the first real (non-demo) admin something to look at: one request on
  // their own listing and one upcoming loan they borrow.
  const others = await ctx.db.query("users").take(1000);
  const admin = demoFor
    ? others.find((u) => u.email === demoFor.toLowerCase())
    : others.find((u) => u.role === "admin" && !isDemoUser(u) && !isE2eUser(u));
  if (admin) {
    const sander = await tool(admin._id, "Orbital sander", "power tools", "good", "125 mm, dust bag and 20 sanding discs.");
    await loan({ toolId: sander, ownerId: admin._id, borrowerId: chloe, start: 2, end: 4, status: "pending", requestedDaysAgo: 0, message: "Refinishing an old table." });
    await loan({ toolId: carpet, ownerId: emma, borrowerId: admin._id, start: 5, end: 6, status: "approved", requestedDaysAgo: 1 });
  }

  return { users: 5, tools: admin ? 12 : 11, loans: admin ? 10 : 8, adminDemo: !!admin };
}

