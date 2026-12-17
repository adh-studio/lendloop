"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { errorMessage } from "@/lib/errors";
import { activityLabel, dateRange, timeAgo } from "@/lib/format";
import { Badge, ErrorText, TrustedBadge, type BadgeTone } from "./ui";

export type LoanView = FunctionReturnType<typeof api.loans.myRequests>[number];

const STATUS: Record<LoanView["status"], { label: string; tone: BadgeTone }> = {
  pending: { label: "Pending", tone: "amber" },
  approved: { label: "Approved", tone: "green" },
  declined: { label: "Declined", tone: "stone" },
  cancelled: { label: "Cancelled", tone: "stone" },
  returned: { label: "Returned", tone: "blue" },
};

type Action = "approve" | "decline" | "cancel" | "markReturned";

export function LoanCard({ loan, perspective }: { loan: LoanView; perspective: "borrower" | "owner" | "admin" }) {
  const mutations = {
    approve: useMutation(api.loans.approve),
    decline: useMutation(api.loans.decline),
    cancel: useMutation(api.loans.cancel),
    markReturned: useMutation(api.loans.markReturned),
  };
  const [busy, setBusy] = useState<Action | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(action: Action) {
    setBusy(action);
    setError(null);
    try {
      await mutations[action]({ loanId: loan._id });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  const status = STATUS[loan.status];
  const counterpart =
    perspective === "borrower" ? (
      <>
        from {loan.owner.displayName} {loan.owner.trustedLender && <TrustedBadge />}
      </>
    ) : perspective === "owner" ? (
      <>requested by {loan.borrower.displayName}</>
    ) : (
      <>
        {loan.borrower.displayName} borrowing from {loan.owner.displayName}
      </>
    );

  return (
    <article className="card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{loan.toolName}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-1 text-sm text-stone-600">{counterpart}</p>
        </div>
        <div className="flex gap-1.5">
          {loan.overdue && <Badge tone="red">Overdue</Badge>}
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
      </div>

      <p className="mt-2 text-sm">
        <span className="font-medium">{dateRange(loan.startDate, loan.endDate)}</span>
        <span className="text-stone-500"> · requested {timeAgo(loan.createdAt)}</span>
      </p>
      {loan.message && <p className="mt-2 rounded-lg bg-stone-50 p-2 text-sm text-stone-700">&ldquo;{loan.message}&rdquo;</p>}

      {loan.activity.length > 0 && (
        <ul className="mt-3 space-y-0.5 text-xs text-stone-500" aria-label="Automation activity">
          {loan.activity.map((item, index) => (
            <li key={index} className={item.status === "failed" ? "text-red-600" : undefined}>
              {activityLabel(item)}
            </li>
          ))}
        </ul>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {perspective === "owner" && loan.status === "pending" && (
          <>
            <button className="btn-primary" disabled={!!busy} onClick={() => run("approve")}>
              {busy === "approve" ? "Approving..." : "Approve"}
            </button>
            <button className="btn-secondary" disabled={!!busy} onClick={() => run("decline")}>
              Decline
            </button>
          </>
        )}
        {perspective === "owner" && loan.status === "approved" && (
          <button className="btn-primary" disabled={!!busy} onClick={() => run("markReturned")}>
            {busy === "markReturned" ? "Saving..." : "Mark as returned"}
          </button>
        )}
        {perspective === "borrower" && loan.status === "pending" && (
          <button className="btn-secondary" disabled={!!busy} onClick={() => run("cancel")}>
            Cancel request
          </button>
        )}
        <ErrorText message={error} />
      </div>
    </article>
  );
}

export function LoanList({
  loans,
  perspective,
}: {
  loans: LoanView[];
  perspective: "borrower" | "owner" | "admin";
}) {
  return (
    <div className="grid gap-3">
      {loans.map((loan) => (
        <LoanCard key={loan._id} loan={loan} perspective={perspective} />
      ))}
    </div>
  );
}
