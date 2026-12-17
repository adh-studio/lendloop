"use client";

import { CATEGORIES, type Category } from "@/convex/lib/constants";
import { capitalize } from "@/lib/format";

export function CategoryFilter({
  value,
  onChange,
}: {
  value: Category | undefined;
  onChange: (value: Category | undefined) => void;
}) {
  const options: (Category | undefined)[] = [undefined, ...CATEGORIES];
  return (
    <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
      {options.map((option) => {
        const active = option === value;
        return (
          <button
            key={option ?? "all"}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option)}
            className={`rounded-full border px-3 py-1 text-sm transition ${
              active
                ? "border-emerald-700 bg-emerald-700 text-white"
                : "border-stone-300 bg-white text-stone-700 hover:border-stone-400"
            }`}
          >
            {option ? capitalize(option) : "All"}
          </button>
        );
      })}
    </div>
  );
}
