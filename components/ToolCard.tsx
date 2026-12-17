"use client";

import { useMutation } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { Availability } from "@/convex/lib/availability";
import { errorMessage } from "@/lib/errors";
import { capitalize } from "@/lib/format";
import { AvailabilityBadge } from "./AvailabilityBadge";
import { BorrowForm } from "./BorrowForm";
import { Badge, ErrorText, TrustedBadge } from "./ui";

export type BoardTool = {
  _id: Id<"tools">;
  name: string;
  category: string;
  condition: string;
  description: string;
  isMine: boolean;
  owner: { displayName: string; trustedLender: boolean };
  availability: Availability;
};

export function ToolCard({ tool, isAdmin }: { tool: BoardTool; isAdmin: boolean }) {
  const [borrowing, setBorrowing] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const removeTool = useMutation(api.tools.remove);

  async function handleRemove() {
    if (!confirm(`Remove "${tool.name}" from the board?`)) return;
    try {
      await removeTool({ toolId: tool._id });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <article className="card flex flex-col">
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-semibold leading-tight">{tool.name}</h3>
        <Badge>{capitalize(tool.category)}</Badge>
      </div>
      <p className="mt-1 text-xs text-stone-500">Condition: {tool.condition}</p>
      {tool.description && <p className="mt-2 line-clamp-3 text-sm text-stone-700">{tool.description}</p>}
      <div className="mt-3">
        <AvailabilityBadge availability={tool.availability} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-stone-600">
        <span>Lent by {tool.isMine ? "you" : tool.owner.displayName}</span>
        {tool.owner.trustedLender && <TrustedBadge />}
      </div>

      <div className="mt-auto pt-3">
        {sent && <p className="text-sm text-emerald-700">Request sent. You will hear back soon.</p>}
        {!tool.isMine && !borrowing && !sent && (
          <button className="btn-secondary w-full" onClick={() => setBorrowing(true)}>
            Request to borrow
          </button>
        )}
        {borrowing && (
          <BorrowForm
            toolId={tool._id}
            onCancel={() => setBorrowing(false)}
            onSent={() => {
              setBorrowing(false);
              setSent(true);
            }}
          />
        )}
        {isAdmin && !tool.isMine && (
          <button className="btn-danger mt-2 w-full" onClick={handleRemove}>
            Remove listing (admin)
          </button>
        )}
        <ErrorText message={error} />
      </div>
    </article>
  );
}
