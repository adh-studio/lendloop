"use client";

import { useMutation } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { Availability } from "@/convex/lib/availability";
import type { DateRange } from "@/convex/lib/dates";
import { capitalize, dateRange } from "@/lib/format";
import { AvailabilityBadge } from "./AvailabilityBadge";
import { BorrowDialog } from "./BorrowDialog";
import { useFeedback } from "./Feedback";
import { CategoryTile, TrustedBadge } from "./ui";

export type BoardTool = {
  _id: Id<"tools">;
  name: string;
  category: string;
  condition: string;
  description: string;
  isMine: boolean;
  owner: { displayName: string; trustedLender: boolean };
  availability: Availability;
  booked: DateRange[];
  myPending: DateRange[];
};

export function ToolCard({ tool, isAdmin }: { tool: BoardTool; isAdmin: boolean }) {
  const [borrowing, setBorrowing] = useState(false);
  const removeTool = useMutation(api.tools.remove);
  const { confirm, attempt } = useFeedback();

  async function handleRemove() {
    const ok = await confirm({
      title: `Remove "${tool.name}" from the board?`,
      body: (
        <>
          As an admin you are removing {tool.owner.displayName}&apos;s listing. Pending requests are declined and the
          borrowers are notified. Loan history is kept.
        </>
      ),
      confirmLabel: "Remove listing",
    });
    if (ok) await attempt(() => removeTool({ toolId: tool._id }), "Listing removed", `"${tool.name}" is no longer on the board.`);
  }

  return (
    <article className="card rise flex flex-col transition hover:shadow-md" data-testid="tool-card" aria-label={tool.name}>
      <div className="flex items-start gap-3">
        <CategoryTile category={tool.category} />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold leading-snug">{tool.name}</h3>
          <p className="text-xs text-stone-500">
            {capitalize(tool.category)} · {capitalize(tool.condition)}
          </p>
        </div>
      </div>
      {tool.description && <p className="mt-3 line-clamp-2 text-sm text-stone-600">{tool.description}</p>}
      <div className="mt-3">
        <AvailabilityBadge availability={tool.availability} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-stone-600">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-stone-100 text-[11px] font-semibold text-stone-700" aria-hidden="true">
          {(tool.isMine ? "You" : tool.owner.displayName).charAt(0)}
        </span>
        <span>Lent by {tool.isMine ? "you" : tool.owner.displayName}</span>
        {tool.owner.trustedLender && <TrustedBadge />}
      </div>

      <div className="mt-auto grid gap-2 pt-4">
        {tool.isMine ? (
          <Link href="/my/listings" className="btn-secondary w-full">
            Manage your listing
          </Link>
        ) : (
          <>
            {tool.myPending.length > 0 && (
              <p className="text-xs text-amber-700">
                You asked for {dateRange(tool.myPending[0].startDate, tool.myPending[0].endDate)}. Waiting for an answer.
              </p>
            )}
            <button className="btn-primary w-full" onClick={() => setBorrowing(true)}>
              {tool.myPending.length > 0 ? "Request other dates" : "Request to borrow"}
            </button>
          </>
        )}
        {isAdmin && !tool.isMine && (
          <button className="btn-ghost w-full py-1.5 text-xs text-red-700 hover:bg-red-50" onClick={handleRemove}>
            Remove listing (admin)
          </button>
        )}
      </div>
      {!tool.isMine && <BorrowDialog tool={tool} open={borrowing} onClose={() => setBorrowing(false)} />}
    </article>
  );
}
