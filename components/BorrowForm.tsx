"use client";

import { useMutation } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { LIMITS } from "@/convex/lib/constants";
import { errorMessage } from "@/lib/errors";
import { useToday } from "@/lib/useToday";
import { ErrorText } from "./ui";

export function BorrowForm({
  toolId,
  onSent,
  onCancel,
}: {
  toolId: Id<"tools">;
  onSent: () => void;
  onCancel: () => void;
}) {
  const today = useToday();
  const requestLoan = useMutation(api.loans.request);
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [message, setMessage] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await requestLoan({ toolId, startDate, endDate, message: message || undefined });
      onSent();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-3 grid gap-2 border-t border-stone-100 pt-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-xs font-medium">
          From
          <input
            type="date"
            className="input"
            required
            min={today}
            value={startDate}
            onChange={(e) => {
              setStartDate(e.target.value);
              if (endDate < e.target.value) setEndDate(e.target.value);
            }}
          />
        </label>
        <label className="grid gap-1 text-xs font-medium">
          To
          <input
            type="date"
            className="input"
            required
            min={startDate}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </label>
      </div>
      <input
        className="input"
        maxLength={LIMITS.messageMax}
        placeholder="Optional note for the lender"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
      />
      <ErrorText message={error} />
      <div className="flex gap-2">
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Sending..." : "Send request"}
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
