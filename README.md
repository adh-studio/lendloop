# LendLoop

**Borrow what you need. Lend what you don't.**

LendLoop is a neighborhood tool-lending board. Neighbors list tools they are willing to lend, request to borrow each other's tools for a date range, and get automated notifications and overdue reminders through n8n.

Stack: Next.js 16 (App Router) · Clerk (authentication) · Convex (data and backend logic) · n8n (self-hosted) · TypeScript · Tailwind CSS 4 · Playwright.

![Browse page](docs/screenshots/browse.png)

---

## Contents

1. [Screenshots](#screenshots)
2. [Features](#features)
3. [Architecture](#architecture)
4. [Local setup](#local-setup)
5. [Environment variables](#environment-variables)
6. [n8n workflows](#n8n-workflows)
7. [Security decisions](#security-decisions)
8. [Data minimization](#data-minimization)
9. [Reliability and error handling](#reliability-and-error-handling)
10. [Testing](#testing)
11. [What I would change for production](#what-i-would-change-for-production)
12. [Project structure](#project-structure)

---

## Screenshots

Taken from the running app with the demo dataset (`npm run screenshots` regenerates them).

| Public landing (signed out) | Borrow calendar |
| --- | --- |
| ![Landing](docs/screenshots/landing.png) | ![Borrow calendar](docs/screenshots/borrow-calendar.png) |
| **Incoming requests with the automation timeline** | **Admin: health, neighbors, every loan** |
| ![Incoming](docs/screenshots/incoming.png) | ![Admin](docs/screenshots/admin.png) |

| Mobile: browse | Mobile: incoming | My requests |
| --- | --- | --- |
| ![Mobile browse](docs/screenshots/mobile-browse.png) | ![Mobile incoming](docs/screenshots/mobile-incoming.png) | ![My requests](docs/screenshots/requests.png) |

---

## Features

**Public page (`/`)**: hero with the tagline, a three-step "how it works", and a live list of tools (name and category only, no owner, description or availability) loaded from Convex. "Sign in to lend or borrow" opens Clerk.

**Signed-in users**

| Page | What it does |
| --- | --- |
| `/tools` Browse | Every active tool with an availability badge (Available now, Booked dates, On loan until, Overdue), text search (press `/`), category chips with counts and an "Available now only" toggle. "Request to borrow" opens a dialog with a calendar. |
| Borrow dialog | Month calendar: past days disabled, booked days struck through, your own pending days marked, live summary ("Dec 19 to Dec 20, 2 days"), and the reason a range is refused (overlap, past, over 30 days) before anything is sent. Optional note to the lender. Keyboard: arrow keys move between days, Enter picks. |
| `/my/listings` | List a tool (dialog), edit it, delete it after an in-app confirmation. Each card shows its availability and how many requests are waiting. |
| `/my/requests` | Your requests grouped as Waiting, Approved, History. Cancel while pending (confirmation). |
| `/my/incoming` | Requests for your tools: approve, decline, mark as returned. Overdue loans first. |
| `/admin` | Admins only: overview counters, automation health (failed deliveries with Retry, n8n errors with Dismiss), neighbors with a Trusted Lender switch, every loan with status filters. Admins also get "Remove listing (admin)" on Browse, behind a confirmation dialog. |

**Across the app**

- Navigation badges: pending incoming requests and your own pending requests, live from Convex.
- Every mutation answers with a toast; errors are mapped to readable text (`FORBIDDEN` becomes "You don't have permission to do that...", `UNAUTHENTICATED` asks you to sign in again; business-rule messages are shown as written by the server).
- Per-loan activity timeline built from the loan, its outbox rows and n8n write-backs: "Request sent", "Lender notified of the request", "Approved by the lender", "Borrower notified of the approval", "Overdue reminder sent to borrower 1 day ago", or "Lender notification not delivered yet" when n8n is down.
- Loading skeletons, empty states with a next step, responsive down to 360 px (scrollable nav and chips), visible focus rings, skip link, labelled controls, native `<dialog>` modals (focus trap, Escape), `prefers-reduced-motion` respected. Motion is CSS only; no UI dependency was added.

**Business rules, all enforced in Convex**

- You cannot borrow your own tool.
- Dates are validated (real calendar days, not in the past, end on or after start, 30 days max).
- A request cannot overlap an approved loan. An overdue loan that has not been marked returned blocks the tool until it comes back.
- Approving re-checks overlaps (another request may have been approved in the meantime), then automatically declines other pending requests for the same dates.
- Status machine: `pending -> approved | declined | cancelled`, `approved -> returned`. Nothing else.
- At most 10 pending requests per borrower (basic abuse limit).
- Listings are soft-deleted to keep loan history. A tool with an approved loan cannot be removed until it is returned; pending requests are declined (and the borrowers notified) when a tool is removed.

---

## Architecture

```mermaid
flowchart LR
  subgraph Browser["Browser: Next.js 16 App Router (client components)"]
    UI["Pages: landing, browse, listings,<br/>requests, incoming, admin"]
  end
  Clerk["Clerk<br/>session JWT (aud: convex,<br/>email + given_name claims)"]
  subgraph Convex["Convex (single source of truth)"]
    F["queries / mutations<br/>requireUser / requireAdmin<br/>+ lib/policy.ts"]
    DB[("users, tools, loans")]
    OB[("webhookDeliveries<br/>(outbox)")]
    AE[("automationEvents<br/>automationErrors")]
    D["notifications.deliver<br/>(action, signed POST,<br/>retries with backoff)"]
    H["http.ts<br/>/n8n/* signed routes"]
  end
  subgraph N8N["n8n (self-hosted)"]
    W1["01 Loan event notifications"]
    W2["02 Overdue reminders (daily 09:00)"]
    W0["00 Error handler"]
  end
  UI -- sign in --> Clerk
  UI -- "useQuery / useMutation + JWT" --> F
  F --> DB
  F -- same transaction --> OB
  OB -- scheduler --> D
  D -- "HMAC: LENDLOOP_TO_N8N_SECRET" --> W1
  W1 & W2 & W0 -- "HMAC: N8N_TO_LENDLOOP_SECRET" --> H
  H --> AE
  AE -. live timeline .-> UI
```

**Why these choices**

- **Convex is the only source of truth and the only place permissions are enforced.** The Next.js proxy only attaches the Clerk session. Pages show a sign-in prompt when signed out, but that is UX: calling any Convex function directly without the right identity fails (the E2E suite checks this).
- **Roles live in a Convex `users` table, not in Clerk `publicMetadata`.** The backend owns authorization, a role change applies on the next request, and the role is read inside the same transaction as the data it protects. Promotion to admin is an `internalMutation`, run from the CLI or the Convex dashboard, never from a browser.
- **Transactional outbox.** A loan mutation writes the status change and a `webhookDeliveries` row in the same transaction, then schedules delivery. If the mutation fails, no event exists; if n8n is down, the event is retried, never lost.
- **Calendar dates as `YYYY-MM-DD` strings.** They compare correctly as strings, have no timezone drift, and make the overlap check a one-liner. Queries receive `today` from the client instead of calling `Date.now()`, which keeps them deterministic and cacheable.
- **Pure logic in `convex/lib/`** (HMAC, dates, policy, idempotency, payload, retry, timeline) with no database access, so it is unit tested directly. The borrow calendar reuses the same validation functions as the server.

---

## Local setup

Prerequisites: Node 20+ (22 recommended), a free Clerk account, and n8n (Docker, or `npm install -g n8n`). Convex can run with or without an account.

### 1. Install

```bash
npm install
cp .env.example .env.local
```

### 2. Convex

Either a cloud dev deployment (free Convex account):

```bash
npx convex dev            # log in, create a project; writes CONVEX_DEPLOYMENT and NEXT_PUBLIC_CONVEX_URL
```

or a fully local backend with no account:

```bash
CONVEX_AGENT_MODE=anonymous npx convex dev
```

Keep it running: it pushes functions and regenerates types on every change. With the anonymous local backend, prefix the other `npx convex ...` commands below with `CONVEX_AGENT_MODE=anonymous` too.

### 3. Clerk

1. In the Clerk dashboard, create an application and copy the keys into `.env.local` (`NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`).
2. Activate the Convex integration (Clerk dashboard, Integrations, Convex). The session token then carries `aud: "convex"`, which is what `convex/auth.config.ts` expects. (A JWT template named `convex` also works.)
3. In **Sessions, Customize session token**, add the two claims the app reads:
   ```json
   { "email": "{{user.primary_email_address}}", "given_name": "{{user.first_name}}" }
   ```
   Without them users still sign in, but have no email for notifications and show as "Neighbor".
4. Give the issuer (the **Frontend API URL**, `https://xxx.clerk.accounts.dev`) to Convex:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://xxx.clerk.accounts.dev
npx convex env set APP_URL http://localhost:3000
```

### 4. Run the app and seed demo data

```bash
npm run dev               # http://localhost:3000
```

Sign in once, then make yourself admin:

```bash
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
# or, by Clerk user id (works even without the email claim):
npx convex run users:setRole '{"clerkUserId":"user_xxx","role":"admin"}'
```

Demo data:

```bash
npx convex run seed:reset   # wipe and reseed: 5 neighbors, 11 tools in 7 categories, 8 loans in every state
                            # (pending, approved, upcoming, overdue, returned, declined, cancelled) with automation history
npx convex run seed:demo    # same dataset, only if it is not there yet (never wipes)
```

`seed:reset` deletes every tool, loan, outbox row, automation event and n8n error, plus the demo users and the Clerk test users (`+clerk_test` emails). Real Clerk users and their roles are kept. The first real admin also gets one listing with a pending request and one upcoming loan, so every page has something to show.

### 5. n8n

Generate one secret per direction and set them in Convex:

```bash
openssl rand -hex 32      # run twice
npx convex env set LENDLOOP_TO_N8N_SECRET <value 1>
npx convex env set N8N_TO_LENDLOOP_SECRET <value 2>
npx convex env set N8N_LOAN_EVENT_WEBHOOK_URL http://localhost:5678/webhook/lendloop-loan-event
```

**With Docker**: put the same two values in `n8n/.env` (from `n8n/.env.example`), set `LENDLOOP_CONVEX_SITE_URL` (`https://<deployment>.convex.site`, or `http://host.docker.internal:3211` for the local backend), then:

```bash
docker compose up -d
docker compose exec n8n n8n import:workflow --separate --input=/workflows
docker compose exec n8n n8n publish:workflow --id=LLerrorHandler01
docker compose exec n8n n8n publish:workflow --id=LLloanEvents0001
docker compose exec n8n n8n publish:workflow --id=LLoverdueRemind1
docker compose restart n8n
```

**Without Docker** (what the end-to-end run below used, n8n 2.16.1 from npm, in its own folder and ports so it never touches another n8n on the machine):

```bash
export N8N_USER_FOLDER=$PWD/.n8n-local N8N_PORT=5690 N8N_RUNNERS_BROKER_PORT=5691
export LENDLOOP_TO_N8N_SECRET=<value 1> N8N_TO_LENDLOOP_SECRET=<value 2>
export LENDLOOP_CONVEX_SITE_URL=http://127.0.0.1:3211
export N8N_BLOCK_ENV_ACCESS_IN_NODE=false NODE_FUNCTION_ALLOW_BUILTIN=crypto CODE_ENABLE_STDOUT=true
n8n import:workflow --separate --input=n8n/workflows
for id in LLerrorHandler01 LLloanEvents0001 LLoverdueRemind1; do n8n publish:workflow --id=$id; done
n8n start                 # then: npx convex env set N8N_LOAN_EVENT_WEBHOOK_URL http://127.0.0.1:5690/webhook/lendloop-loan-event
```

Mock notifications appear in the n8n output as `[lendloop] notify ...` and `[lendloop] reminder ...` lines. To run the reminders now instead of at 09:00: `n8n execute --id=LLoverdueRemind1` (with the same environment).

> Importing through the CLI keeps the workflow ids, so the "Error workflow" setting of workflows 01 and 02 points at the error handler automatically. If you import through the UI, open each workflow's Settings and select "LendLoop - Error handler" again.

A Convex cloud deployment cannot reach `localhost`. Expose n8n with a tunnel (for example `cloudflared tunnel --url http://localhost:5678`) and use that URL in `N8N_LOAN_EVENT_WEBHOOK_URL`. With the local Convex backend no tunnel is needed.

Without the n8n variables the app still works: deliveries are marked `skipped`, the loan timeline says the notification was not delivered, and the admin page offers Retry.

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
- **Signed-in board**: the owner's first name and Trusted Lender badge, never an email. The borrow calendar receives booked date ranges only, never who booked them, plus the viewer's own pending ranges.
- **Admin page**: the only place an email is displayed, to admins, so they can identify a neighbor.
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
npm run check        # typecheck + eslint + vitest (53 unit tests)
npm run build        # production build
npm run test:e2e     # Playwright, 7 end-to-end tests against the running app
npm run screenshots  # regenerates docs/screenshots from the running app
```

**Unit tests** (`tests/`, vitest): HMAC signing and verification (tampered body or timestamp, wrong secret, stale and future timestamps, malformed headers, weak secrets, byte-for-byte equality with Node's `createHmac`, which n8n uses), date range overlap including edge days and the overdue-until-returned rule, range validation, availability, every RBAC rule and the status machine, the idempotency decision table, the webhook payload field list, retry policy, and the activity timeline (ordering and wording).

**End-to-end tests** (`e2e/`, Playwright + `@clerk/testing`). Global setup fetches a Clerk Testing Token, creates three Clerk test users through the Backend API if they do not exist (`lendloop-lena`, `lendloop-bo`, `lendloop-ada`, all `+clerk_test@example.com`, so no real email is sent; code 424242 if a code is ever asked), signs each in once so their Convex row exists, and promotes Ada with `users:setRole`. Tests sign in with `clerk.signIn({ emailAddress })` (sign-in token, no password). They need the dev server and Convex running, and a Clerk **development** secret key in `.env.local`. Covered:

1. Public page lists tools without owner details, and `tools.listPublic` returns only `_id`, `name`, `category`; the signed-in board query refuses anonymous callers (`UNAUTHENTICATED`).
2. Signed-out visitors get the sign-in prompt on app pages.
3. Lender lists, edits and deletes a tool (with "Keep it" then "Delete listing" in the confirmation dialog), with toasts.
4. Borrower searches, opens the calendar (past days disabled, Send disabled until a range is picked), requests 3 days with a note; the server rejects past dates and a duplicate pending request (`INVALID`).
5. Non-owner: no Approve or Decline buttons in the UI, and `approve`, `markReturned`, `tools.update`, `tools.remove`, `loans.listAll` all return `FORBIDDEN` when called directly with the borrower's token; `/admin` shows "Admins only".
6. Lender sees the Incoming badge, approves; the borrower sees the 3 booked days in the calendar and an overlapping range is refused; a free range is requested and declined; the lender marks the loan returned.
7. Admin turns on Trusted Lender (badge visible on Browse), removes the listing through the confirmation dialog, and cannot approve someone else's request (`FORBIDDEN`).

Last run on this machine: `7 passed (1.3m)` with `E2E_EXPECT_N8N=1`, which also asserts that the n8n write-backs ("Lender notified...", "Borrower notified of the approval") show up on the loan cards. Without n8n, leave that variable unset.

**Automation, verified end to end** against a local anonymous Convex backend and a real n8n 2.16.1 (npm install, isolated folder and port, fresh secrets):

- Request from the UI: n8n logged `[lendloop] notify Emma <e***@example.com>: ... would like to borrow your Lawn mower (2026-12-28 to 2026-12-29)` and the card showed "Lender notified of the request just now".
- Approve from the UI: `[lendloop] notify Chloe <c***@example.com>: ... approved your request for the Orbital sander` and "Borrower notified of the approval just now".
- Overdue reminders (`n8n execute --id=LLoverdueRemind1`): one `[lendloop] reminder to Ben <b***@example.com>: ... the Cordless drill was due back on 2026-12-15 (2 days ago)`, the card showed "Overdue reminder sent to borrower just now"; a second run sent nothing (idempotency key per loan per day).
- Forged signatures: webhook with a wrong secret answered `401 {"error":"unauthorized"}` (n8n logged `rejected webhook: bad_signature`); Convex `/n8n/overdue-loans` with a wrong secret and `/n8n/automation-events` unsigned both answered `401`; the correctly signed call answered `200`.

Not automated: the n8n part of the E2E suite depends on an n8n instance being wired up, and the daily 09:00 schedule itself was not waited for (the same workflow was run on demand).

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
- **Tests**: `convex-test` integration tests for the mutations, and the Playwright suite in CI against a preview deployment with its own Clerk dev instance and a throwaway Convex deployment (so `seed:reset` can never touch shared data).
- **Pagination**: the board, requests and admin lists read capped pages (100 to 200 rows); a growing neighborhood needs `usePaginatedQuery` and counters maintained in the mutations for the nav badges.
- **Observability**: structured logs and an alert when `webhookDeliveries` has failed rows or the reminder job did not run for a day.

---

## Project structure

```
app/
  page.tsx                 public landing (hero, how it works, live tool list)
  layout.tsx               Clerk + Convex + feedback (toasts, confirm) providers, header, footer
  (app)/layout.tsx         UserGate: sign-in prompt, user sync
  (app)/tools/             browse, search, filter, borrow
  (app)/my/listings/       create, edit, delete own tools
  (app)/my/requests/       own borrow requests
  (app)/my/incoming/       requests on own tools
  (app)/admin/             admin dashboard
components/                Modal, Feedback (toasts + confirm), DateRangePicker, BorrowDialog,
                           ToolCard, LoanCard (timeline), ToolForm, Header, ui primitives
lib/                       client helpers (errors, formatting, categories, today)
convex/
  schema.ts                tables and indexes
  convex.config.ts         declared env vars
  auth.config.ts           Clerk JWT issuer
  users.ts tools.ts loans.ts       public functions (RBAC enforced)
  notifications.ts         outbox, signed delivery, retries, admin view
  automation.ts            internal functions behind the n8n routes
  http.ts                  signed HTTP routes for n8n
  seed.ts                  demo data: seed:demo, seed:reset (internal)
  lib/                     pure logic: hmac, dates, policy, idempotency,
                           events (payload), retry, availability, timeline, auth
n8n/
  workflows/               exported n8n workflow JSON (00, 01, 02)
  .env.example             n8n secrets template
e2e/                       Playwright tests, Clerk test users, screenshot script
tests/                     vitest unit tests
docs/screenshots/          README screenshots
docker-compose.yml         self-hosted n8n
proxy.ts                   Clerk middleware (Next.js 16 proxy)
```
