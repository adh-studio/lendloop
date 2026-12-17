import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { getCurrentUser, notFound, requireAdmin } from "./lib/auth";

/**
 * Upserts the signed-in Clerk user. Called by the client once per session.
 * Only a display name (first name) and email are kept: the name is shown to
 * neighbors, the email is only ever sent to n8n to notify that same person.
 */
export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Not signed in");

    const displayName =
      identity.givenName?.trim() || identity.name?.trim().split(/\s+/)[0] || "Neighbor";
    const email = typeof identity.email === "string" ? identity.email.toLowerCase() : undefined;

    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
      .unique();

    if (existing) {
      if (existing.displayName !== displayName || existing.email !== email) {
        await ctx.db.patch(existing._id, { displayName, email });
      }
      return existing._id;
    }
    return ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      displayName,
      email,
      role: "user",
      trustedLender: false,
    });
  },
});

/** The current user's public profile, without the token identifier. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (!user) return null;
    return {
      _id: user._id,
      displayName: user.displayName,
      role: user.role,
      trustedLender: user.trustedLender,
    };
  },
});

export const listForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").take(500);
    return users.map((u) => ({
      _id: u._id,
      displayName: u.displayName,
      email: u.email,
      role: u.role,
      trustedLender: u.trustedLender,
    }));
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    const target = await ctx.db.get(userId);
    if (!target) throw notFound("User");
    await ctx.db.patch(userId, { trustedLender: trusted });
  },
});

/**
 * Role changes are internal: they cannot be called from a browser, only from
 * the Convex dashboard or CLI, e.g.
 *   npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
 *   npx convex run users:setRole '{"clerkUserId":"user_123","role":"admin"}'
 * The Clerk user id works even when the session token carries no email claim.
 */
export const setRole = internalMutation({
  args: {
    email: v.optional(v.string()),
    clerkUserId: v.optional(v.string()),
    role: v.union(v.literal("admin"), v.literal("user")),
  },
  handler: async (ctx, { email, clerkUserId, role }) => {
    if (!email && !clerkUserId) throw new Error("Pass email or clerkUserId.");
    let target = null;
    if (email) {
      target = await ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", email.toLowerCase()))
        .first();
    }
    if (!target && clerkUserId) {
      const suffix = `|${clerkUserId}`;
      const all = await ctx.db.query("users").collect();
      target = all.find((u) => u.tokenIdentifier.endsWith(suffix)) ?? null;
    }
    if (!target) throw new Error("No matching user. Sign in once first.");
    await ctx.db.patch(target._id, { role });
    return target._id;
  },
});
