import { defineApp } from "convex/server";
import { v } from "convex/values";

// Declared env vars are validated at deploy time and typed via `env`.
// Only the Clerk issuer is required; without the n8n values the outbox marks
// events as "skipped" (visible on the admin page) instead of failing.
const app = defineApp({
  env: {
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
    APP_URL: v.optional(v.string()),
    N8N_LOAN_EVENT_WEBHOOK_URL: v.optional(v.string()),
    LENDLOOP_TO_N8N_SECRET: v.optional(v.string()),
    N8N_TO_LENDLOOP_SECRET: v.optional(v.string()),
  },
});

export default app;
