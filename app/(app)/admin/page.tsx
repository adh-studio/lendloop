"use client";

import { useMutation, useQuery } from "convex/react";
import { LoanList } from "@/components/LoanCard";
import { Badge, EmptyState, Loading, PageTitle, TrustedBadge } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import { timeAgo } from "@/lib/format";
import { useToday } from "@/lib/useToday";

export default function AdminPage() {
  const me = useQuery(api.users.me);
  if (me === undefined) return <Loading />;
  if (me?.role !== "admin") {
    return <EmptyState>This page is for neighborhood admins.</EmptyState>;
  }
  return <AdminDashboard />;
}

function AdminDashboard() {
  const today = useToday();
  const loans = useQuery(api.loans.listAll, { today });
  const users = useQuery(api.users.listForAdmin);
  const problems = useQuery(api.notifications.problems);
  const setTrusted = useMutation(api.users.setTrustedLender);
  const retry = useMutation(api.notifications.retryDelivery);

  return (
    <main>
      <PageTitle
        title="Admin"
        subtitle="Moderate the board, review every loan and keep an eye on automations. Remove listings from the Browse page."
      />

      <section className="mb-10">
        <h2 className="mb-3 text-lg font-semibold">Automation health</h2>
        {problems === undefined ? (
          <Loading />
        ) : problems.deliveries.length === 0 && problems.workflowErrors.length === 0 ? (
          <EmptyState>All webhook deliveries and workflows are healthy.</EmptyState>
        ) : (
          <div className="grid gap-2">
            {problems.deliveries.map((d) => (
              <div key={d._id} className="card flex flex-wrap items-center justify-between gap-2 text-sm">
                <div>
                  <Badge tone={d.status === "failed" ? "red" : "amber"}>{d.status}</Badge>{" "}
                  <span className="font-medium">{d.eventType}</span>{" "}
                  <span className="text-stone-500">
                    after {d.attempts} attempt(s), {timeAgo(d.createdAt)}
                  </span>
                  {d.lastError && <p className="mt-1 text-xs text-stone-500">{d.lastError}</p>}
                </div>
                <button className="btn-secondary" onClick={() => retry({ deliveryId: d._id })}>
                  Retry
                </button>
              </div>
            ))}
            {problems.workflowErrors.map((e) => (
              <div key={e._id} className="card text-sm">
                <Badge tone="red">n8n error</Badge> <span className="font-medium">{e.workflow}</span>
                {e.node && <span className="text-stone-500"> at node {e.node}</span>}
                <span className="text-stone-500"> · {timeAgo(e.createdAt)}</span>
                <p className="mt-1 text-xs text-stone-600">{e.message}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="mb-10">
        <h2 className="mb-3 text-lg font-semibold">Neighbors</h2>
        {users === undefined ? (
          <Loading />
        ) : (
          <div className="card divide-y divide-stone-100 p-0">
            {users.map((user) => (
              <div key={user._id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{user.displayName}</span>
                  <span className="text-stone-500">{user.email}</span>
                  {user.role === "admin" && <Badge>admin</Badge>}
                  {user.trustedLender && <TrustedBadge />}
                </div>
                <button
                  className="btn-secondary"
                  onClick={() => setTrusted({ userId: user._id, trusted: !user.trustedLender })}
                >
                  {user.trustedLender ? "Remove Trusted Lender" : "Mark as Trusted Lender"}
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold">All loans</h2>
        {loans === undefined ? (
          <Loading />
        ) : loans.length === 0 ? (
          <EmptyState>No loans yet.</EmptyState>
        ) : (
          <LoanList loans={loans} perspective="admin" />
        )}
      </section>
    </main>
  );
}
