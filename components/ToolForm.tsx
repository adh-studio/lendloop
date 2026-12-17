"use client";

import { useState, type FormEvent } from "react";
import { CATEGORIES, CONDITIONS, LIMITS, type Category, type Condition } from "@/convex/lib/constants";
import { errorMessage } from "@/lib/errors";
import { capitalize } from "@/lib/format";
import { ErrorText } from "./ui";

export type ToolInput = { name: string; category: Category; condition: Condition; description: string };

const EMPTY: ToolInput = { name: "", category: "power tools", condition: "good", description: "" };

export function ToolForm({
  initial = EMPTY,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: ToolInput;
  submitLabel: string;
  onSubmit: (input: ToolInput) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const [values, setValues] = useState<ToolInput>(initial);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof ToolInput>(key: K, value: ToolInput[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSubmit(values);
      if (initial === EMPTY) setValues(EMPTY);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm sm:col-span-2">
        <span className="font-medium">Name</span>
        <input
          className="input"
          required
          minLength={2}
          maxLength={LIMITS.nameMax}
          placeholder="Cordless drill"
          value={values.name}
          onChange={(e) => set("name", e.target.value)}
        />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Category</span>
        <select className="input" value={values.category} onChange={(e) => set("category", e.target.value as Category)}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {capitalize(c)}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Condition</span>
        <select className="input" value={values.condition} onChange={(e) => set("condition", e.target.value as Condition)}>
          {CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {capitalize(c)}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1 text-sm sm:col-span-2">
        <span className="font-medium">Short description</span>
        <textarea
          className="input min-h-20"
          maxLength={LIMITS.descriptionMax}
          placeholder="18V, two batteries, bits included."
          value={values.description}
          onChange={(e) => set("description", e.target.value)}
        />
      </label>
      <div className="flex items-center gap-2 sm:col-span-2">
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Saving..." : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
        <ErrorText message={error} />
      </div>
    </form>
  );
}
