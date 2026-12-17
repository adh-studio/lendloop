import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { env, httpAction, type ActionCtx } from "./_generated/server";
import { isIsoDate, todayIso } from "./lib/dates";
import { SIGNATURE_HEADER, TIMESTAMP_HEADER, verify } from "./lib/hmac";

const MAX_BODY_BYTES = 64 * 1024;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

/**
 * Wraps a handler so it only runs for requests signed by n8n with
 * N8N_TO_LENDLOOP_SECRET. The reason for a rejection is logged, never echoed.
 */
function signed(handler: (ctx: ActionCtx, body: Record<string, unknown>) => Promise<Response>) {
  return httpAction(async (ctx, request) => {
    const secret = env.N8N_TO_LENDLOOP_SECRET;
    if (!secret) {
      console.error("[http] N8N_TO_LENDLOOP_SECRET is not configured");
      return json(503, { error: "not_configured" });
    }
    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) return json(413, { error: "too_large" });

    const result = await verify({
      secret,
      rawBody,
      timestamp: request.headers.get(TIMESTAMP_HEADER),
      signature: request.headers.get(SIGNATURE_HEADER),
    });
    if (!result.ok) {
      console.warn(`[http] rejected ${new URL(request.url).pathname}: ${result.reason}`);
      return json(401, { error: "unauthorized" });
    }

    let body: unknown;
    try {
      body = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      return json(400, { error: "invalid_json" });
    }
    if (typeof body !== "object" || body === null || Array.isArray(body)) {
      return json(400, { error: "invalid_body" });
    }
    try {
      return await handler(ctx, body as Record<string, unknown>);
    } catch (err) {
      // Argument validation errors from Convex land here.
      console.warn(`[http] bad request: ${err instanceof Error ? err.message : String(err)}`);
      return json(400, { error: "invalid_arguments" });
    }
  });
}

const str = (value: unknown) => (typeof value === "string" ? value : undefined);

const http = httpRouter();

http.route({
  path: "/n8n/overdue-loans",
  method: "POST",
  handler: signed(async (ctx, body) => {
    const asOf = str(body.asOf) ?? todayIso();
    if (!isIsoDate(asOf)) return json(400, { error: "invalid_asOf" });
    return json(200, await ctx.runQuery(internal.automation.overdueLoans, { asOf }));
  }),
});

http.route({
  path: "/n8n/automation-events",
  method: "POST",
  handler: signed(async (ctx, body) => {
    const result = await ctx.runMutation(internal.automation.recordEvent, {
      idempotencyKey: str(body.idempotencyKey) ?? "",
      loanId: str(body.loanId) ?? "",
      kind: body.kind as "request_notification" | "overdue_reminder",
      status: body.status as "processing" | "sent" | "failed",
      detail: str(body.detail),
    });
    return json(result.ok ? 200 : 422, result);
  }),
});

http.route({
  path: "/n8n/workflow-errors",
  method: "POST",
  handler: signed(async (ctx, body) => {
    const result = await ctx.runMutation(internal.automation.recordWorkflowError, {
      workflow: str(body.workflow) ?? "unknown",
      node: str(body.node),
      message: str(body.message) ?? "unknown error",
      executionId: str(body.executionId),
    });
    return json(200, result);
  }),
});

export default http;
