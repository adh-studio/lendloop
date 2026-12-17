import { defineSchema, defineTable } from "convex/server";
import { v, type Validator } from "convex/values";
import { CATEGORIES, CONDITIONS } from "./lib/constants";

// Builds a validator such as v.union(v.literal("garden"), ...) from a const list,
// so the list in lib/constants.ts stays the single source of truth.
const literalUnion = <T extends readonly [string, ...string[]]>(values: T) =>
  v.union(...values.map((value) => v.literal(value))) as unknown as Validator<
    T[number],
    "required",
    never
  >;

export const category = literalUnion(CATEGORIES);
export const condition = literalUnion(CONDITIONS);

export const loanStatus = v.union(
  v.literal("pending"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("cancelled"),
  v.literal("returned"),
);

export const automationKind = v.union(
  v.literal("request_notification"),
  v.literal("overdue_reminder"),
);

export const automationStatus = v.union(
  v.literal("processing"),
  v.literal("sent"),
  v.literal("failed"),
);

export default defineSchema({
  // One row per Clerk user. Role lives here (not in Clerk metadata) so the
  // backend owns authorization and can change it without a token refresh.
  users: defineTable({
    tokenIdentifier: v.string(),
    displayName: v.string(),
    email: v.optional(v.string()),
    role: v.union(v.literal("admin"), v.literal("user")),
    trustedLender: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category,
    condition,
    description: v.string(),
    removed: v.boolean(),
    removedBy: v.optional(v.id("users")),
  })
    .index("by_removed", ["removed"])
    .index("by_removed_category", ["removed", "category"])
    .index("by_owner", ["ownerId"]),

  // A borrow request and, once approved, the loan itself.
  loans: defineTable({
    toolId: v.id("tools"),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    status: loanStatus,
    message: v.optional(v.string()),
    // Set by the seed to backdate demo requests; real requests use _creationTime.
    requestedAt: v.optional(v.number()),
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_tool_status", ["toolId", "status"])
    .index("by_owner", ["ownerId"])
    .index("by_owner_status", ["ownerId", "status"])
    .index("by_borrower", ["borrowerId"])
    .index("by_borrower_status", ["borrowerId", "status"])
    .index("by_status_end", ["status", "endDate"]),

  // Outbox of events Convex must deliver to n8n. Only references are stored;
  // the payload is built at send time with the minimum fields n8n needs.
  webhookDeliveries: defineTable({
    eventId: v.string(),
    eventType: v.string(),
    loanStatus,
    loanId: v.id("loans"),
    recipientId: v.id("users"),
    status: v.union(
      v.literal("pending"),
      v.literal("delivered"),
      v.literal("failed"),
      v.literal("skipped"),
    ),
    attempts: v.number(),
    lastError: v.optional(v.string()),
    deliveredAt: v.optional(v.number()),
  })
    .index("by_event", ["eventId"])
    .index("by_status", ["status"])
    .index("by_loan", ["loanId"]),

  // Write-backs from n8n, keyed by an idempotency key so retries never duplicate.
  automationEvents: defineTable({
    idempotencyKey: v.string(),
    loanId: v.id("loans"),
    kind: automationKind,
    status: automationStatus,
    detail: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_key", ["idempotencyKey"])
    .index("by_loan", ["loanId"]),

  // Failures reported by the n8n error workflow, surfaced on the admin page.
  automationErrors: defineTable({
    workflow: v.string(),
    node: v.optional(v.string()),
    message: v.string(),
    executionId: v.optional(v.string()),
    fingerprint: v.string(),
  }).index("by_fingerprint", ["fingerprint"]),
});
