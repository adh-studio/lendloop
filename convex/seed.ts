import { internalMutation } from "./_generated/server";

/**
 * Demo data for local testing, internal only:
 *   npx convex run seed:demo
 * Creates three neighbors, a few tools, one pending request and one overdue
 * loan so the overdue-reminder workflow has something to do. Idempotent.
 */
export const demo = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", "demo|ana"))
      .unique();
    if (existing) return { seeded: false };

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
    const chloe = await user("chloe", "Chloe");

    const tool = (ownerId: typeof ana, name: string, category: "power tools" | "garden" | "camping" | "kitchen", description: string) =>
      ctx.db.insert("tools", { ownerId, name, category, condition: "good", description, removed: false });
    const drill = await tool(ana, "Cordless drill", "power tools", "18V with two batteries.");
    const tent = await tool(ben, "4-person tent", "camping", "Easy setup, stakes included.");
    await tool(chloe, "Stand mixer", "kitchen", "Dough hook and whisk.");
    await tool(ana, "Hedge trimmer", "garden", "Electric, 20 m cable.");

    const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
    await ctx.db.insert("loans", {
      toolId: drill,
      ownerId: ana,
      borrowerId: ben,
      startDate: day(-6),
      endDate: day(-2),
      status: "approved",
      decidedAt: Date.now(),
    });
    await ctx.db.insert("loans", {
      toolId: tent,
      ownerId: ben,
      borrowerId: chloe,
      startDate: day(3),
      endDate: day(5),
      status: "pending",
      message: "For a weekend at the lake.",
    });
    return { seeded: true };
  },
});
