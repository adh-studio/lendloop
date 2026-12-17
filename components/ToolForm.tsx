"use client";

import { useId, useState, type FormEvent } from "react";
import { CATEGORIES, CONDITIONS, LIMITS, type Category, type Condition } from "@/convex/lib/constants";
import { categoryStyle } from "@/lib/categories";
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
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const nameError = useId();

  const set = <K extends keyof ToolInput>(key: K, value: ToolInput[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  const nameProblem = values.name.trim().length < 2 ? "Give it a name of at least 2 characters." : null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    if (nameProblem) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit(values);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Name</span>
        <input
          className="input"
          required
          maxLength={LIMITS.nameMax}
          placeholder="Cordless drill"
          value={values.name}
          aria-invalid={touched && !!nameProblem}
          aria-describedby={touched && nameProblem ? nameError : undefined}
          onChange={(e) => set("name", e.target.value)}
          onBlur={() => setTouched(true)}
          autoFocus
        />
        {touched && <ErrorText id={nameError} message={nameProblem} />}
      </label>

      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">Category</span>
        <select className="input" value={values.category} onChange={(e) => set("category", e.target.value as Category)}>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {categoryStyle(c).glyph} {capitalize(c)}
            </option>
          ))}
        </select>
      </label>

      <fieldset className="grid gap-1.5 text-sm">
        <legend className="mb-1.5 font-medium">Condition</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CONDITIONS.map((c) => (
            <label
              key={c}
              className={`chip cursor-pointer justify-center has-focus-visible:ring-2 has-focus-visible:ring-emerald-600 ${
                values.condition === c
                  ? "border-emerald-700 bg-emerald-50 font-medium text-emerald-800"
                  : "border-stone-200 bg-white text-stone-700 hover:border-stone-300"
              }`}
            >
              <input
                type="radio"
                name="condition"
                value={c}
                className="sr-only"
                checked={values.condition === c}
                onChange={() => set("condition", c)}
              />
              {capitalize(c)}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="grid gap-1.5 text-sm">
        <span className="font-medium">
          Short description <span className="font-normal text-stone-500">(optional)</span>
        </span>
        <textarea
          className="input min-h-24"
          maxLength={LIMITS.descriptionMax}
          placeholder="18V, two batteries, bits included."
          value={values.description}
          onChange={(e) => set("description", e.target.value)}
        />
        <span className="text-right text-xs text-stone-400">
          {values.description.length}/{LIMITS.descriptionMax}
        </span>
      </label>

      <ErrorText message={error} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel && (
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Saving..." : submitLabel}
        </button>
      </div>
    </form>
  );
}
