# LendLoop

**Borrow what you need. Lend what you don't.**

LendLoop is a neighborhood tool-lending board. Neighbors list tools they are willing to lend, request to borrow each other's tools for a date range, and get automated notifications and overdue reminders through n8n.

Stack: Next.js 16 (App Router) · Clerk (authentication) · Convex (data and backend logic) · n8n (self-hosted with Docker) · TypeScript.

---

## Contents

1. [Features](#features)
2. [Architecture](#architecture)
3. [Local setup](#local-setup)
4. [Environment variables](#environment-variables)
5. [n8n workflows](#n8n-workflows)
6. [Security decisions](#security-decisions)
7. [Data minimization](#data-minimization)
8. [Reliability and error handling](#reliability-and-error-handling)
9. [Testing](#testing)
10. [What I would change for production](#what-i-would-change-for-production)
11. [Project structure](#project-structure)

---

## Features

**Public page (`/`)**: name, tagline, a read-only list of available tools (name and category only, no owner details) loaded live from Convex, and a "Sign in to lend or borrow" button that opens Clerk.

**Signed-in users**

| Page | What it does |
| --- | --- |
| `/tools` Browse | Every active tool with its availability (Available, Booked, On loan until, Overdue), filterable by category. Request to borrow for a date range, with an optional note. |
| `/my/listings` | List a tool (name, category, condition, short description), edit it or delete it. |
| `/my/requests` | Your borrow requests with their status. Cancel while pending. |
| `/my/incoming` | Requests for your tools: approve, decline, mark as returned. |
| `/admin` | Admins only: automation health (failed webhook deliveries with a Retry button, n8n workflow errors), every loan, and the "Trusted Lender" toggle. Admins also get a "Remove listing" button on every card in Browse. |

Every loan card shows its recent automation activity, for example "Notification sent 5 min ago" or "Reminder sent 2 days ago".

**Business rules, all enforced in Convex**

- You cannot borrow your own tool.
- Dates are validated (real calendar days, not in the past, end on or after start, 30 days max).
- A request cannot overlap an approved loan. An overdue loan that has not been marked returned blocks the tool until it comes back.
- Approving re-checks overlaps (another request may have been approved in the meantime), then automatically declines other pending requests for the same dates, so nobody waits for an answer that can only be no.
- Status machine: `pending -> approved | declined | cancelled`, `approved -> returned`. Nothing else.
- At most 10 pending requests per borrower (basic abuse limit).
- Listings are soft-deleted to keep loan history. A tool with an approved loan cannot be removed until it is returned; pending requests are declined (and the borrowers notified) when a tool is removed.

---

## Architecture

```
            Browser (Next.js App Router, client components)
              |  Clerk session (JWT, audience "convex")
              v
  +-------------------------- Convex ---------------------------+
  |  queries / mutations      every one calls requireUser() or  |
  |  tools.ts loans.ts        requireAdmin(), then lib/policy.ts |
  |  users.ts                                                    |
  |        | same transaction                                    |
  |        v                                                     |
  |  webhookDeliveries (outbox) --scheduler--> notifications.    |
  |                                            deliver (action)  |
  |  automationEvents  <--+                    signs + POSTs,    |
  |  automationErrors  <--+                    retries w/ backoff|
  |        ^  http.ts: signed routes /n8n/*         |            |
  +--------|----------------------------------------|------------+
           | HMAC (N8N_TO_LENDLOOP_SECRET)           | HMAC (LENDLOOP_TO_N8N_SECRET)
           |                                         v
  +--------------------------- n8n ------------------------------+
  | 01 Loan event notifications: Webhook -> verify -> 202 ->     |
  |    claim (idempotency) -> notify (mock) -> record sent       |
  | 02 Overdue reminders (daily 09:00): fetch overdue -> per     |
  |    loan: claim -> remind (mock) -> record sent / failed      |
  | 00 Error handler: Error Trigger -> report to Convex admin    |
  +--------------------------------------------------------------+
```

**Why these choices**

- **Convex is the only source of truth and the only place permissions are enforced.** The Next.js proxy only attaches the Clerk session. Pages show a sign-in prompt when signed out, but that is UX: calling any Convex function directly without the right identity fails.
- **Roles live in a Convex `users` table, not in Clerk `publicMetadata`.** The backend owns authorization, a role change applies on the next request (no JWT refresh or custom JWT template claim needed), and the role can be read inside the same transaction as the data it protects. Promotion to admin is an `internalMutation`, so no browser can call it; it is run from the CLI or the Convex dashboard. The trade-off is one extra indexed read per request, which is negligible.
- **Transactional outbox.** A loan mutation writes the status change and a `webhookDeliveries` row in the same transaction, then schedules delivery. If the mutation fails, no event exists; if n8n is down, the event is retried, never lost.
- **Calendar dates as `YYYY-MM-DD` strings.** They compare correctly as strings, have no timezone drift, and make the overlap check a one-liner. Queries receive `today` from the client instead of calling `Date.now()`, which keeps them deterministic and cacheable (a Convex best practice). Mutations use server time and accept the earliest timezone's "today" so nobody's local today is rejected as the past.
- **Pure logic in `convex/lib/`** (HMAC, dates, policy, idempotency, payload, retry) with no database access, so it is unit tested directly.

---

## Local setup

Prerequisites: Node 20+ (22 recommended), Docker (for n8n), a free Clerk account. Convex can run with or without an account (see step 2).

### 1. Install

```bash
npm install
cp .env.example .env.local
```

### 2. Convex

Either a cloud dev deployment (needs a free Convex account):

```bash
npx convex dev            # log in, create a project; writes CONVEX_DEPLOYMENT and NEXT_PUBLIC_CONVEX_URL
```

or a fully local backend with no account:

```bash
CONVEX_AGENT_MODE=anonymous npx convex dev
```

Keep this running: it pushes functions and regenerates types on every change.

### 3. Clerk

1. In the Clerk dashboard, create an application and copy the keys into `.env.local` (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`).
2. Activate the Convex integration (Clerk dashboard, Integrations, Convex), or create a JWT template named `convex`. Copy the **Frontend API URL** (looks like `https://xxx.clerk.accounts.dev`).
   Then in **Sessions, Customize session token**, add the two claims the app reads (the managed `aud` claim stays):
   ```json
   { "email": "{{user.primary_email_address}}", "given_name": "{{user.first_name}}" }
   ```
   Without them users still sign in, but have no email for notifications and show as "Neighbor".
3. Give it to Convex:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://xxx.clerk.accounts.dev
npx convex env set APP_URL http://localhost:3000
```

### 4. Run the app

```bash
npm run dev               # http://localhost:3000
```

Sign in once, then make yourself admin:

```bash
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
# or, by Clerk user id (works even without the email claim):
npx convex run users:setRole '{"clerkUserId":"user_xxx","role":"admin"}'
```

Optional demo data (three neighbors, four tools, one pending request, one overdue loan):

```bash
npx convex run seed:demo
```

### 5. n8n

```bash
cp n8n/.env.example n8n/.env
openssl rand -hex 32      # run twice: one value per direction
```

Put the two values in `n8n/.env` and set the same values in Convex:

```bash
npx convex env set LENDLOOP_TO_N8N_SECRET <value 1>
npx convex env set N8N_TO_LENDLOOP_SECRET <value 2>
npx convex env set N8N_LOAN_EVENT_WEBHOOK_URL http://localhost:5678/webhook/lendloop-loan-event
```

Set `LENDLOOP_CONVEX_SITE_URL` in `n8n/.env` to your Convex HTTP actions URL (`https://<deployment>.convex.site`, or `http://host.docker.internal:3211` for the local backend). Then:

```bash
docker compose up -d
docker compose exec n8n n8n import:workflow --separate --input=/workflows
docker compose exec n8n n8n publish:workflow --id=LLerrorHandler01
docker compose exec n8n n8n publish:workflow --id=LLloanEvents0001
docker compose exec n8n n8n publish:workflow --id=LLoverdueRemind1
docker compose restart n8n
```

Open http://localhost:5678 to see the workflows and their executions. Mock notifications appear in `docker compose logs -f n8n` as `[lendloop] ...` lines.

> Importing through the CLI keeps the workflow ids, so the "Error workflow" setting of workflows 01 and 02 points at the error handler automatically. If you import through the UI instead, n8n may assign new ids: open each workflow's Settings and select "LendLoop - Error handler" again.

A Convex cloud deployment cannot reach `localhost`. To receive webhooks from it, expose n8n with a tunnel (for example `cloudflared tunnel --url http://localhost:5678`) and use that URL in `N8N_LOAN_EVENT_WEBHOOK_URL`. With the local Convex backend no tunnel is needed.

Without the n8n variables the app still works: deliveries are marked `skipped` and listed on the admin page with a Retry button.

---

## Environment variables

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_CONVEX_URL` | `.env.local` | Convex client URL (written by `npx convex dev`). |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `.env.local` | Clerk publishable key. |
| `CLERK_SECRET_KEY` | `.env.local` | Clerk secret key, server only. |
| `CLERK_JWT_ISSUER_DOMAIN` | Convex env | Clerk issuer that Convex trusts (required). |
| `APP_URL` | Convex env | Base URL used in notification links. |
| `N8N_LOAN_EVENT_WEBHOOK_URL` | Convex env | n8n production webhook URL for loan events. |
| `LENDLOOP_TO_N8N_SECRET` | Convex env and `n8n/.env` | Signs Convex to n8n webhooks. |
| `N8N_TO_LENDLOOP_SECRET` | Convex env and `n8n/.env` | Signs n8n to Convex calls. |
| `LENDLOOP_CONVEX_SITE_URL` | `n8n/.env` | Convex HTTP actions base URL. |
| `N8N_ENCRYPTION_KEY` | `n8n/.env` | Encrypts n8n's credential store. |

Convex variables are declared and validated in `convex/convex.config.ts` and read through the typed `env` object. All `.env*` files except the `.example` ones are git-ignored.

---

## n8n workflows

Exported JSON in [`n8n/workflows/`](n8n/workflows). They were imported and run against a real n8n 2.16.1 during development (see [Testing](#testing)).

### 01 Loan event notifications

Triggered by Convex whenever a request is created or changes status (`loan.requested`, `loan.approved`, `loan.declined`, `loan.cancelled`, `loan.returned`).

1. **Webhook** (`POST /webhook/lendloop-loan-event`, raw body kept).
2. **Verify signature**: timestamp within 5 minutes, HMAC recomputed over the raw body, compared with `crypto.timingSafeEqual`. Failure answers **401** and stops.
3. **Accept (202)**: answers Convex right away, so a slow channel never causes Convex to retry.
4. **Build notification**: picks only the fields the message needs (first names, tool name, dates, link).
5. **Claim (idempotency)**: `POST /n8n/automation-events` with key `notify:<eventId>` and status `processing`. If Convex says this event was already sent (or is being sent), the run stops here.
6. **Send notification (mock)**: logs the message with the email masked (`a***@example.com`). Swap this node for Send Email, Slack or Twilio in production.
7. **Record sent**, or on failure **Record failed** then **Fail loudly** (Stop and Error, which triggers the error workflow).

The recipient is whoever did not cause the change: the lender for new and cancelled requests, the borrower for approvals, declines and returns.

### 02 Overdue reminders

Runs every day at 09:00 (plus a manual trigger for testing).

1. **Fetch overdue loans**: signed `POST /n8n/overdue-loans`. Convex returns approved loans whose end date has passed, each with a `reminderKey` = `reminder:<loanId>:<YYYY-MM-DD>`, and already leaves out loans reminded today.
2. **One item per loan**, then **claim** the key, **send** the reminder (mock), and **record** `sent` or `failed`.

One reminder per loan per day, however many times the workflow runs or retries.

### 00 Error handler

Set as the Error workflow of 01 and 02. Receives the failed execution, logs it, and reports `{ workflow, node, message, executionId }` to Convex (`POST /n8n/workflow-errors`, deduplicated by execution id). Admins see it on `/admin` under "Automation health".

All Convex calls from n8n use HTTP Request nodes with **Retry on fail** (4 tries, 3 s apart) and a 10 s timeout.

---

## Security decisions

**Authentication and authorization**

- Clerk issues the session; Convex verifies the JWT (`convex/auth.config.ts`). The user is always derived server-side from `ctx.auth.getUserIdentity()`; no function accepts a user id from the client to decide who is acting.
- Every public function starts with `requireUser` or `requireAdmin` (`convex/lib/auth.ts`), then asks a pure policy function (`convex/lib/policy.ts`) whether this actor may do this to this record: owner-only edits, lender-only approve/decline/return, borrower-only cancel, owner-or-admin removal, admin-only loan list and Trusted Lender toggle.
- Admins moderate but do not impersonate: an admin can remove any listing and see every loan, but cannot approve a request on someone else's tool or edit their listing.
- Role changes are internal functions (CLI or dashboard only).
- Errors are `ConvexError`s with a code (`UNAUTHENTICATED`, `FORBIDDEN`, `INVALID`, `NOT_FOUND`) and a human message; nothing internal is leaked.
- Inputs are validated by Convex validators (categories and conditions are literal unions generated from one constant list) and length limits.

**Webhooks in both directions** (`convex/lib/hmac.ts`, same scheme in the n8n Code nodes)

- Headers: `X-LendLoop-Timestamp: <unix seconds>` and `X-LendLoop-Signature: v1=<hex HMAC-SHA256(secret, "<timestamp>.<raw body>")>`.
- The timestamp is inside the signed string, so it cannot be altered; requests more than 5 minutes old or in the future are rejected, which bounds the replay window. Inside that window, a replayed request is harmless because every write is idempotent.
- Comparison is constant time (`crypto.subtle.verify` in Convex, `crypto.timingSafeEqual` in n8n).
- Secrets shorter than 32 characters are refused instead of used.
- **One secret per direction**, so a leaked n8n-side secret cannot be used to impersonate Convex to n8n, and vice versa. The `v1=` prefix allows rotating the scheme later.
- Rejections return a generic `401 unauthorized`; the precise reason is only logged.
- Convex HTTP routes also cap the body at 64 KB and only expose three narrow internal operations. There is no generic "write anything" endpoint for n8n.

**Secrets**

- Convex secrets live in the Convex deployment env, n8n secrets in `n8n/.env` passed to the container. The exported workflow JSON only contains `$env.NAME` references (checked: no secret values in the repo).
- `n8n/.env` and `.env.local` are git-ignored; only `.example` files with placeholders are committed.

---

## Data minimization

- **Public page**: only tool name and category. No owner, description or availability.
- **Signed-in board**: the owner's first name and Trusted Lender badge, never an email.
- **Users table**: Clerk token identifier, first name (derived from the Clerk profile), email (only used to notify that same person), role, Trusted Lender flag. Nothing else is copied from Clerk.
- **Outbox rows** store references (loan id, recipient id, status), not personal data. The webhook payload is assembled at send time by a single function, `buildLoanEventPayload` in `convex/lib/events.ts`, and a unit test pins its exact field list.
- **Loan event payload**: event id and type, loan id and dates, tool name, the recipient's id, first name and email, and the counterparty's first name. Not included: the counterparty's email, descriptions, the borrower's note, roles or Clerk ids.
- **Overdue endpoint**: per loan, the tool name, end date, days overdue, and the borrower's first name and email. No lender data.
- **In n8n**, the first Code node after verification narrows the payload further, and logs mask the email address.
- **Write-backs** store only kind, status, a short channel label and a timestamp.

---

## Reliability and error handling

| Failure | What happens |
| --- | --- |
| n8n down, timeout, 5xx, 429 | Convex retries the delivery with exponential backoff (15 s, 30 s, 1 min ... capped at 30 min), up to 6 attempts. |
| 4xx from n8n (for example a bad signature) | No retry, since it cannot succeed: marked `failed` at once, logged with `console.error`. |
| Delivery finally failed or n8n not configured | Listed on `/admin` with the error and a **Retry** button. |
| Duplicate delivery (Convex retried after n8n already received it) | n8n's claim step sees the `notify:<eventId>` key and skips sending. |
| Overdue workflow run twice, or retried | The claim on `reminder:<loanId>:<date>` lets only one run send; a key already `sent` is never re-sent or downgraded. |
| A run dies after claiming | The `processing` claim expires after 10 minutes, so the next run can take over. |
| Notification channel fails | Recorded as `failed` in Convex, then Stop and Error triggers the error workflow. |
| Convex unreachable from n8n | HTTP nodes retry 4 times; then the execution fails and the error workflow reports it. |
| Any n8n workflow failure | Error workflow logs it and reports it to Convex, where it appears on `/admin`. Failed executions are kept in n8n. |

The idempotency rules are one pure function, `decideWrite` in `convex/lib/idempotency.ts` (claim-then-confirm), covered by unit tests. Delivery is at least once and events carry `occurredAt`, so consumers do not need ordering guarantees.

---

## Testing

```bash
npm test             # vitest: 50 unit tests
npm run typecheck    # tsc --noEmit
npm run lint         # eslint (next config)
npm run build        # production build
```

Unit tests (`tests/`) cover HMAC signing and verification (tampered body, tampered timestamp, wrong secret, stale and future timestamps, malformed headers, weak secrets, and byte-for-byte equality with Node's `createHmac`, which is what n8n uses), date range overlap including edge days and the overdue-until-returned rule, range validation, availability, every RBAC rule and the status machine, the idempotency decision table, the webhook payload field list, retry policy and the activity labels.

During development the full flow was also exercised against a local anonymous Convex backend and a real n8n 2.16.1 instance:

- RBAC through the Convex CLI with different identities (`npx convex run ... --identity`): strangers and borrowers get `FORBIDDEN` on approve, edit, admin queries; borrowing your own tool, past dates, duplicate pending requests and overlaps are rejected.
- Signed HTTP endpoints: wrong secret, tampered body, stale timestamp and unsigned calls all return 401; claim, concurrent claim, confirm, duplicate confirm and re-claim behave as described above.
- Outbox: a 503 from the receiver is retried after backoff and then delivered.
- n8n: all three workflows import and activate; Convex events produce notifications and `sent` write-backs; a replayed signed webhook produces no second notification; the reminders workflow sends one reminder per overdue loan and nothing on a second run; a forced failure reaches the error workflow and shows up in Convex.

---

## What I would change for production

- **Real channels**: replace the two mock Code nodes with an email or SMS node, with a per-user notification preference stored in Convex.
- **Secrets management**: n8n credentials or external secrets (Vault, AWS Secrets Manager) instead of container env, plus a documented rotation that accepts two secrets during the switch.
- **Stronger replay protection**: store seen signatures (or a nonce) for the 5-minute window, in addition to idempotent writes.
- **Network**: expose only the n8n webhook path publicly (reverse proxy, TLS), keep the n8n editor behind SSO or a VPN, and rate-limit the webhook.
- **Scale**: the board computes availability per tool on read, which is fine for a neighborhood. For thousands of tools I would paginate and maintain a denormalized `availability` field updated in the loan mutations.
- **n8n hardening**: queue mode with workers and Postgres instead of SQLite, task runners in external mode, and alerting (Slack or email) from the error workflow in addition to the admin page.
- **Clerk webhooks** (`user.updated`, `user.deleted`) to keep names and emails in sync and delete personal data when an account is deleted (GDPR), instead of syncing only on sign-in.
- **Timezones**: a neighborhood timezone setting instead of UTC for "today" and the reminder schedule.
- **Tests**: `convex-test` integration tests for the mutations and a Playwright run with Clerk testing tokens, both in CI.
- **Observability**: structured logs and an alert when `webhookDeliveries` has failed rows or the reminder job did not run for a day.

---

## Project structure

```
app/
  page.tsx                 public landing (read-only tool list)
  layout.tsx               Clerk + Convex providers, header
  (app)/layout.tsx         UserGate: sign-in prompt, user sync
  (app)/tools/             browse and borrow
  (app)/my/listings/       create, edit, delete own tools
  (app)/my/requests/       own borrow requests
  (app)/my/incoming/       requests on own tools
  (app)/admin/             admin dashboard
components/                UI pieces (cards, forms, badges, gate)
lib/                       client helpers (formatting, errors, today)
convex/
  schema.ts                tables and indexes
  convex.config.ts         declared env vars
  auth.config.ts           Clerk JWT issuer
  users.ts tools.ts loans.ts       public functions (RBAC enforced)
  notifications.ts         outbox, signed delivery, retries, admin view
  automation.ts            internal functions behind the n8n routes
  http.ts                  signed HTTP routes for n8n
  seed.ts                  demo data (internal)
  lib/                     pure logic: hmac, dates, policy, idempotency,
                           events (payload), retry, availability, auth
n8n/
  workflows/               exported n8n workflow JSON (00, 01, 02)
  .env.example             n8n secrets template
tests/                     vitest unit tests
docker-compose.yml         self-hosted n8n
proxy.ts                   Clerk middleware (Next.js 16 proxy)
```
