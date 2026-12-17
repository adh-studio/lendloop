"use client";

import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";
import { dateRange, timeAgo, timelineText, type TimelineTone } from "@/lib/format";
import { useFeedback } from "./Feedback";
import { Badge, CategoryTile, TrustedBadge, type BadgeTone } from "./ui";

export type LoanView = FunctionReturnType<typeof api.loans.myRequests>[number];
type Perspective = "borrower" | "owner" | "admin";

const STATUS: Record<LoanView["status"], { label: string; tone: BadgeTone }> = {
  pending: { label: "Pending", tone: "amber" },
  approved: { label: "Approved", tone: "green" },
  declined: { label: "Declined", tone: "stone" },
  cancelled: { label: "Cancelled", tone: "stone" },
  returned: { label: "Returned", tone: "blue" },
};

const DOT: Record<TimelineTone, string> = {
  success: "bg-emerald-500",
  pending: "bg-amber-400 animate-pulse",
  error: "bg-red-500",
  neutral: "bg-stone-300",
};

type Action = "approve" | "decline" | "cancel" | "markReturned";

/** Re-render every 30 s so "2 min ago" stays true without a reload. */
function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function LoanCard({ loan, perspective }: { loan: LoanView; perspective: Perspective }) {
  const mutations = {
    approve: useMutation(api.loans.approve),
    decline: useMutation(api.loans.decline),
    cancel: useMutation(api.loans.cancel),
    markReturned: useMutation(api.loans.markReturned),
  };
  const { attempt, confirm } = useFeedback();
  const [busy, setBusy] = useState<Action | null>(null);
  const [showAll, setShowAll] = useState(false);
  const now = useNow();

  const borrower = loan.borrower.displayName;
  const SUCCESS: Record<Action, [string, string]> = {
    approve: ["Request approved", `${borrower} will be notified. Other overlapping requests were declined.`],
    decline: ["Request declined", `${borrower} will be notified.`],
    cancel: ["Request cancelled", `${loan.owner.displayName} will be notified.`],
    markReturned: ["Marked as returned", `The ${loan.toolName} is available again.`],
  };

  async function run(action: Action) {
    if (action === "cancel") {
      const ok = await confirm({
        title: "Cancel this request?",
        body: `${loan.owner.displayName} will be told you no longer need the ${loan.toolName}.`,
        confirmLabel: "Cancel request",
      });
      if (!ok) return;
    }
    setBusy(action);
    await attempt(() => mutations[action]({ loanId: loan._id }), ...SUCCESS[action]);
    setBusy(null);
  }

  const status = STATUS[loan.status];
  const timeline = loan.timeline;
  const shown = showAll ? timeline : timeline.slice(-3);

  const counterpart =
    perspective === "borrower" ? (
      <>
        from <strong className="font-medium text-stone-800">{loan.owner.displayName}</strong>
        {loan.owner.trustedLender && <TrustedBadge />}
      </>
    ) : perspective === "owner" ? (
      <>
        requested by <strong className="font-medium text-stone-800">{borrower}</strong>
      </>
    ) : (
      <>
        <strong className="font-medium text-stone-800">{borrower}</strong> borrowing from{" "}
        <strong className="font-medium text-stone-800">{loan.owner.displayName}</strong>
      </>
    );

  return (
    <article
      className={`card rise ${loan.overdue ? "border-red-200 ring-1 ring-red-100" : ""}`}
      data-testid="loan-card"
      aria-label={`${loan.toolName}, ${status.label}`}
    >
      <div className="flex flex-wrap items-start gap-3">
        <CategoryTile category={loan.toolCategory} />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold leading-snug">{loan.toolName}</h3>
          <p className="mt-0.5 flex flex-wrap items-center gap-1 text-sm text-stone-600">{counterpart}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {loan.overdue && (
            <Badge tone="red" dot>
              Overdue {loan.daysOverdue} day{loan.daysOverdue === 1 ? "" : "s"}
            </Badge>
          )}
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="inline-flex items-center gap-1.5 font-medium">
          <svg viewBox="0 0 20 20" className="h-4 w-4 text-stone-400" aria-hidden="true">
            <rect x="3" y="4.5" width="14" height="12" rx="2" stroke="currentColor" strokeWidth="1.6" fill="none" />
            <path d="M3 8.5h14M7 3v3M13 3v3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          {dateRange(loan.startDate, loan.endDate)}
        </span>
        <span className="text-stone-500">requested {timeAgo(loan.createdAt, now)}</span>
      </div>
      {loan.message && (
        <p className="mt-3 rounded-xl bg-stone-50 px-3 py-2 text-sm text-stone-700">&ldquo;{loan.message}&rdquo;</p>
      )}

      {timeline.length > 0 && (
        <div className="mt-4 border-t border-stone-100 pt-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Activity</p>
            {timeline.length > 3 && (
              <button type="button" className="text-xs font-medium text-emerald-700 hover:underline" onClick={() => setShowAll(!showAll)}>
                {showAll ? "Show less" : `Show all ${timeline.length}`}
              </button>
            )}
          </div>
          <ol className="relative space-y-2 pl-4" aria-label="Activity timeline" data-testid="loan-timeline">
            <span className="absolute bottom-1.5 left-[3px] top-1.5 w-px bg-stone-200" aria-hidden="true" />
            {shown.map((item, index) => {
              const { text, tone } = timelineText(item);
              return (
                <li key={`${item.type}-${item.at}-${index}`} className="relative flex flex-wrap items-baseline gap-x-2 text-xs">
                  <span className={`absolute -left-4 top-1 h-[7px] w-[7px] rounded-full ring-2 ring-white ${DOT[tone]}`} aria-hidden="true" />
                  <span className={tone === "error" ? "font-medium text-red-700" : "text-stone-700"}>{text}</span>
                  <time className="text-stone-400" dateTime={new Date(item.at).toISOString()}>
                    {timeAgo(item.at, now)}
                  </time>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {(perspective === "owner" || perspective === "borrower") && (
        <div className="mt-4 flex flex-wrap items-center gap-2 empty:hidden">
          {perspective === "owner" && loan.status === "pending" && (
            <>
              <button className="btn-primary" disabled={!!busy} onClick={() => run("approve")}>
                {busy === "approve" ? "Approving..." : "Approve"}
              </button>
              <button className="btn-secondary" disabled={!!busy} onClick={() => run("decline")}>
                {busy === "decline" ? "Declining..." : "Decline"}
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
              {busy === "cancel" ? "Cancelling..." : "Cancel request"}
            </button>
          )}
        </div>
      )}
    </article>
  );
}

export function LoanList({ loans, perspective }: { loans: LoanView[]; perspective: Perspective }) {
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {loans.map((loan) => (
        <LoanCard key={loan._id} loan={loan} perspective={perspective} />
      ))}
    </div>
  );
}
