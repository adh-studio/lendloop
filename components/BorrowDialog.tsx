"use client";

import { useMutation } from "convex/react";
import { useId, useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import { LIMITS } from "@/convex/lib/constants";
import { daysBetween, type DateRange } from "@/convex/lib/dates";
import { errorMessage } from "@/lib/errors";
import { dateRange } from "@/lib/format";
import { useToday } from "@/lib/useToday";
import { DateRangePicker, rangeProblem } from "./DateRangePicker";
import { useFeedback } from "./Feedback";
import { Modal } from "./Modal";
import type { BoardTool } from "./ToolCard";
import { CategoryTile, ErrorText } from "./ui";

export function BorrowDialog({ tool, open, onClose }: { tool: BoardTool; open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Borrow the ${tool.name}`}
      description={<>Lent by {tool.owner.displayName}. They will be notified and can approve or decline.</>}
    >
      {open && <BorrowForm tool={tool} onDone={onClose} />}
    </Modal>
  );
}

function BorrowForm({ tool, onDone }: { tool: BoardTool; onDone: () => void }) {
  const today = useToday();
  const requestLoan = useMutation(api.loans.request);
  const { toast } = useFeedback();
  const [range, setRange] = useState<DateRange | null>(null);
  const [message, setMessage] = useState("");
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const errorId = useId();

  const problem = range ? rangeProblem(range, today, tool.booked, tool.myPending) : null;
  const days = range ? daysBetween(range.startDate, range.endDate) + 1 : 0;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!range || problem) return;
    setSaving(true);
    setServerError(null);
    try {
      await requestLoan({ toolId: tool._id, ...range, message: message.trim() || undefined });
      toast("success", "Request sent", `${tool.owner.displayName} will be notified about ${dateRange(range.startDate, range.endDate)}.`);
      onDone();
    } catch (err) {
      setServerError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4" aria-describedby={problem || serverError ? errorId : undefined}>
      <div className="flex items-center gap-3 rounded-xl bg-stone-50 p-3">
        <CategoryTile category={tool.category} size="sm" />
        <div className="min-w-0 text-sm">
          <p className="truncate font-medium">{tool.name}</p>
          <p className="text-xs text-stone-500">Condition: {tool.condition}</p>
        </div>
      </div>

      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">When do you need it?</legend>
        <DateRangePicker today={today} booked={tool.booked} myPending={tool.myPending} value={range} onChange={setRange} />
        {!problem && !serverError && (
          <p className="min-h-5 text-sm" aria-live="polite" data-testid="range-summary">
            {!range ? (
              <span className="text-stone-500">Pick a start day, then an end day.</span>
            ) : (
              <span className="text-stone-700">
                <strong className="font-semibold">{dateRange(range.startDate, range.endDate)}</strong>, {days} day
                {days === 1 ? "" : "s"}
              </span>
            )}
          </p>
        )}
        <ErrorText id={errorId} message={problem ?? serverError} />
      </fieldset>

      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">
          Note for {tool.owner.displayName} <span className="font-normal text-stone-500">(optional)</span>
        </span>
        <textarea
          className="input min-h-16"
          maxLength={LIMITS.messageMax}
          placeholder="What is it for? When can you pick it up?"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <span className="text-right text-xs text-stone-400">
          {message.length}/{LIMITS.messageMax}
        </span>
      </label>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn-secondary" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn-primary" disabled={!range || !!problem || saving}>
          {saving ? "Sending..." : "Send request"}
        </button>
      </div>
    </form>
  );
}
