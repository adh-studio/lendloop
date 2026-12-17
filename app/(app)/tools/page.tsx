"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ToolCard } from "@/components/ToolCard";
import { CardSkeletons, EmptyState, PageTitle } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import { CATEGORIES, type Category } from "@/convex/lib/constants";
import { categoryStyle } from "@/lib/categories";
import { capitalize } from "@/lib/format";
import { useToday } from "@/lib/useToday";

export default function ToolsPage() {
  const today = useToday();
  const tools = useQuery(api.tools.list, { today });
  const me = useQuery(api.users.me);
  const [category, setCategory] = useState<Category | undefined>();
  const [search, setSearch] = useState("");
  const [availableOnly, setAvailableOnly] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // "/" focuses the search box, like most boards.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement;
      if (event.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const tool of tools ?? []) map.set(tool.category, (map.get(tool.category) ?? 0) + 1);
    return map;
  }, [tools]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (tools ?? []).filter(
      (tool) =>
        (!category || tool.category === category) &&
        (!availableOnly || tool.availability.state === "available") &&
        (!q || `${tool.name} ${tool.description} ${tool.category}`.toLowerCase().includes(q)),
    );
  }, [tools, category, search, availableOnly]);

  const filtering = !!category || !!search.trim() || availableOnly;

  return (
    <main>
      <PageTitle
        title="Browse tools"
        subtitle="Everything your neighbors are willing to lend. Pick dates, send a request, done."
        action={
          <Link href="/my/listings?new=1" className="btn-primary">
            <span aria-hidden="true">+</span> List a tool
          </Link>
        }
      />

      <div className="mb-5 grid gap-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative flex-1">
            <span className="sr-only">Search tools</span>
            <svg viewBox="0 0 20 20" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" aria-hidden="true">
              <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.8" fill="none" />
              <path d="M13 13l4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
            <input
              ref={searchRef}
              type="search"
              className="input pl-9 pr-10"
              placeholder="Search drills, tents, ladders..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded border border-stone-200 px-1.5 text-[11px] text-stone-400 sm:block">
              /
            </kbd>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-700">
            <input
              type="checkbox"
              className="h-4 w-4 rounded accent-emerald-700"
              checked={availableOnly}
              onChange={(e) => setAvailableOnly(e.target.checked)}
            />
            Available now only
          </label>
        </div>

        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter by category">
          <CategoryChip active={!category} onClick={() => setCategory(undefined)} label="All" count={tools?.length} />
          {CATEGORIES.map((c) => (
            <CategoryChip
              key={c}
              active={category === c}
              onClick={() => setCategory(category === c ? undefined : c)}
              label={capitalize(c)}
              glyph={categoryStyle(c).glyph}
              count={counts.get(c) ?? 0}
            />
          ))}
        </div>
      </div>

      {tools === undefined ? (
        <CardSkeletons />
      ) : visible.length === 0 ? (
        filtering ? (
          <EmptyState
            glyph="🔍"
            title="No tools match these filters"
            action={
              <button
                className="btn-secondary"
                onClick={() => {
                  setCategory(undefined);
                  setSearch("");
                  setAvailableOnly(false);
                }}
              >
                Clear filters
              </button>
            }
          >
            Try another word or category. Or ask a neighbor to list it.
          </EmptyState>
        ) : (
          <EmptyState
            title="The board is empty"
            action={
              <Link href="/my/listings?new=1" className="btn-primary">
                List the first tool
              </Link>
            }
          >
            Nobody has listed a tool yet. Start the loop.
          </EmptyState>
        )
      ) : (
        <>
          <p className="mb-3 text-sm text-stone-500" aria-live="polite">
            {visible.length} tool{visible.length === 1 ? "" : "s"}
            {filtering ? " match" : ""}
          </p>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {visible.map((tool) => (
              <ToolCard key={tool._id} tool={tool} isAdmin={me?.role === "admin"} />
            ))}
          </div>
        </>
      )}
    </main>
  );
}

function CategoryChip({
  active,
  onClick,
  label,
  glyph,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  glyph?: string;
  count?: number;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`chip ${
        active
          ? "border-emerald-700 bg-emerald-700 text-white shadow-sm"
          : "border-stone-200 bg-white text-stone-700 hover:border-stone-300 hover:bg-stone-50"
      }`}
    >
      {glyph && <span aria-hidden="true">{glyph}</span>}
      {label}
      {count !== undefined && (
        <span className={`text-xs ${active ? "text-emerald-100" : "text-stone-400"}`}>{count}</span>
      )}
    </button>
  );
}
