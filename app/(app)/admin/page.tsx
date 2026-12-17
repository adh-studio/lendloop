"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { useFeedback } from "@/components/Feedback";
import { LoanList, type LoanView } from "@/components/LoanCard";
import { Badge, CardSkeletons, EmptyState, Loading, PageTitle, SectionTitle, Skeleton } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { timeAgo } from "@/lib/format";
import { useToday } from "@/lib/useToday";

export default function AdminPage() {
  const me = useQuery(api.users.me);
  if (me === undefined) return <Loading />;
  if (me?.role !== "admin") {
    return (
      <div className="mt-10">
        <EmptyState glyph="🔒" title="Admins only">
          This page is for neighborhood admins. Roles are assigned from the Convex CLI, never from the browser.
        </EmptyState>
      </div>
    );
  }
  return <AdminDashboard />;
}

const FILTERS = [
  { key: "all", label: "All", match: () => true },
  { key: "pending", label: "Pending", match: (l: LoanView) => l.status === "pending" },
  { key: "out", label: "Lent out", match: (l: LoanView) => l.status === "approved" && !l.overdue },
  { key: "overdue", label: "Overdue", match: (l: LoanView) => l.overdue },
  { key: "closed", label: "Closed", match: (l: LoanView) => ["declined", "cancelled", "returned"].includes(l.status) },
] as const;

function AdminDashboard() {
  const today = useToday();
  const loans = useQuery(api.loans.listAll, { today });
  const users = useQuery(api.users.listForAdmin);
  const tools = useQuery(api.tools.listPublic);
  const problems = useQuery(api.notifications.problems);
  const setTrusted = useMutation(api.users.setTrustedLender);
  const retry = useMutation(api.notifications.retryDelivery);
  const dismiss = useMutation(api.notifications.dismissWorkflowError);
  const { attempt } = useFeedback();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");

  const issues = problems ? problems.deliveries.length + problems.workflowErrors.length : undefined;
  const stats = [
    { label: "Listings", value: tools?.length },
    { label: "Neighbors", value: users?.length },
    { label: "Pending requests", value: loans?.filter((l) => l.status === "pending").length },
    { label: "Lent out", value: loans?.filter((l) => l.status === "approved").length },
    { label: "Overdue", value: loans?.filter((l) => l.overdue).length, alert: true },
    { label: "Automation issues", value: issues, alert: true },
  ];

  const filterDef = FILTERS.find((f) => f.key === filter)!;
  const visibleLoans = loans?.filter(filterDef.match);

  return (
    <main>
      <PageTitle
        title="Admin"
        subtitle="Moderate the board, review every loan and keep an eye on the n8n automations. Remove listings from the Browse page."
      />

      <section aria-label="Overview" className="mb-10 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => (
          <div key={s.label} className="card p-4!">
            <p className="text-xs font-medium text-stone-500">{s.label}</p>
            {s.value === undefined ? (
              <Skeleton className="mt-2 h-7 w-10" />
            ) : (
              <p className={`mt-1 text-2xl font-semibold tabular-nums ${s.alert && s.value > 0 ? "text-red-600" : ""}`}>{s.value}</p>
            )}
          </div>
        ))}
      </section>

      <section className="mb-10" aria-labelledby="health-title">
        <SectionTitle count={issues}>
          <span id="health-title">Automation health</span>
        </SectionTitle>
        {problems === undefined ? (
          <CardSkeletons count={1} layout="list" />
        ) : issues === 0 ? (
          <div className="card flex items-center gap-3 border-emerald-200 bg-emerald-50/50">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-600 text-white" aria-hidden="true">
              <svg viewBox="0 0 20 20" className="h-4 w-4">
                <path d="M5 10.5l3 3 7-7" stroke="currentColor" strokeWidth="2.4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
            <div className="text-sm">
              <p className="font-medium text-emerald-900">All automations are healthy</p>
              <p className="text-emerald-800/80">No failed webhook deliveries and no n8n workflow errors.</p>
            </div>
          </div>
        ) : (
          <div className="grid gap-2">
            {problems.deliveries.map((d) => (
              <div key={d._id} className="card flex flex-wrap items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={d.status === "failed" ? "red" : "amber"}>{d.status === "failed" ? "Delivery failed" : "Not sent"}</Badge>
                    <span className="font-medium">{d.eventType}</span>
                    <span className="text-stone-500">
                      {d.attempts} attempt{d.attempts === 1 ? "" : "s"}, {timeAgo(d.createdAt)}
                    </span>
                  </div>
                  {d.lastError && <p className="mt-1 break-words text-xs text-stone-500">{d.lastError}</p>}
                </div>
                <button
                  className="btn-secondary"
                  onClick={() => attempt(() => retry({ deliveryId: d._id }), "Delivery queued again", "It will be sent to n8n in a moment.")}
                >
                  Retry
                </button>
              </div>
            ))}
            {problems.workflowErrors.map((e) => (
              <div key={e._id} className="card flex flex-wrap items-center justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="red">n8n error</Badge>
                    <span className="font-medium">{e.workflow}</span>
                    {e.node && <span className="text-stone-500">at {e.node}</span>}
                    <span className="text-stone-500">{timeAgo(e.createdAt)}</span>
                  </div>
                  <p className="mt-1 break-words text-xs text-stone-600">{e.message}</p>
                </div>
                <button
                  className="btn-ghost"
                  onClick={() => attempt(() => dismiss({ errorId: e._id }), "Error dismissed")}
                >
                  Dismiss
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mb-10" aria-labelledby="neighbors-title">
        <SectionTitle count={users?.length}>
          <span id="neighbors-title">Neighbors</span>
        </SectionTitle>
        {users === undefined ? (
          <CardSkeletons count={1} layout="list" />
        ) : (
          <ul className="card divide-y divide-stone-100 p-0!" data-testid="neighbors">
            {users.map((user) => (
              <NeighborRow
                key={user._id}
                user={user}
                onToggle={(trusted) =>
                  attempt(
                    () => setTrusted({ userId: user._id, trusted }),
                    trusted ? `${user.displayName} is now a Trusted Lender` : `Trusted Lender removed from ${user.displayName}`,
                  )
                }
              />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="loans-title">
        <SectionTitle count={loans?.length}>
          <span id="loans-title">All loans</span>
        </SectionTitle>
        <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" role="group" aria-label="Filter loans">
          {FILTERS.map((f) => {
            const count = loans?.filter(f.match).length;
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(f.key)}
                className={`chip ${active ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"}`}
              >
                {f.label}
                {count !== undefined && <span className={active ? "text-stone-300" : "text-stone-400"}>{count}</span>}
              </button>
            );
          })}
        </div>
        {visibleLoans === undefined ? (
          <CardSkeletons count={2} layout="list" />
        ) : visibleLoans.length === 0 ? (
          <EmptyState glyph="✨" title="Nothing here">
            No loans match this filter.
          </EmptyState>
        ) : (
          <LoanList loans={visibleLoans} perspective="admin" />
        )}
      </section>
    </main>
  );
}

function NeighborRow({
  user,
  onToggle,
}: {
  user: { _id: Id<"users">; displayName: string; email?: string; role: "admin" | "user"; trustedLender: boolean };
  onToggle: (trusted: boolean) => void;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm sm:px-5" data-testid="neighbor-row">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-50 font-semibold text-emerald-800" aria-hidden="true">
          {user.displayName.charAt(0)}
        </span>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            {user.displayName}
            {user.role === "admin" && <Badge tone="violet">Admin</Badge>}
          </p>
          <p className="truncate text-xs text-stone-500" data-testid="neighbor-email">
            {user.email ?? "No email on file"}
          </p>
        </div>
      </div>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm text-stone-700">
        Trusted Lender
        <button
          type="button"
          role="switch"
          aria-checked={user.trustedLender}
          aria-label={`Trusted Lender: ${user.displayName}`}
          onClick={() => onToggle(!user.trustedLender)}
          className={`relative h-6 w-11 rounded-full transition ${user.trustedLender ? "bg-emerald-600" : "bg-stone-300"}`}
        >
          <span
            className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
              user.trustedLender ? "translate-x-5" : ""
            }`}
          />
        </button>
      </label>
    </li>
  );
}
