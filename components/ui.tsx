import type { ReactNode } from "react";
import { categoryStyle } from "@/lib/categories";
import { capitalize } from "@/lib/format";

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-6 mt-8 flex flex-wrap items-end justify-between gap-3 sm:mt-10">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-stone-600">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function SectionTitle({ children, count }: { children: ReactNode; count?: number }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-stone-500">
      {children}
      {count !== undefined && <span className="rounded-full bg-stone-200 px-2 py-0.5 text-xs text-stone-700">{count}</span>}
    </h2>
  );
}

export function EmptyState({
  title,
  children,
  glyph = "🧰",
  action,
}: {
  title?: string;
  children?: ReactNode;
  glyph?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-dashed border-stone-300 bg-white/70 px-6 py-10 text-center">
      <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-stone-100 text-2xl" aria-hidden="true">
        {glyph}
      </div>
      {title && <p className="font-medium text-stone-800">{title}</p>}
      {children && <div className="mx-auto mt-1 max-w-md text-sm text-stone-600">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Placeholder blocks shown while a Convex query loads. */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton rounded-md ${className}`} aria-hidden="true" />;
}

export function CardSkeletons({ count = 6, layout = "grid" }: { count?: number; layout?: "grid" | "list" }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={layout === "grid" ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "grid gap-3"}
    >
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="card">
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-xl" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          </div>
          <Skeleton className="mt-4 h-3 w-full" />
          <Skeleton className="mt-2 h-3 w-4/5" />
          <Skeleton className="mt-4 h-8 w-full rounded-lg" />
        </div>
      ))}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 py-16 text-sm text-stone-500">
      <span className="spinner" aria-hidden="true" />
      {label}...
    </div>
  );
}

const BADGE_TONES = {
  green: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  amber: "bg-amber-50 text-amber-800 ring-amber-600/25",
  red: "bg-red-50 text-red-700 ring-red-600/20",
  stone: "bg-stone-100 text-stone-700 ring-stone-500/20",
  blue: "bg-sky-50 text-sky-800 ring-sky-600/20",
  violet: "bg-violet-50 text-violet-800 ring-violet-600/20",
} as const;

export type BadgeTone = keyof typeof BADGE_TONES;

export function Badge({ tone = "stone", children, dot }: { tone?: BadgeTone; children: ReactNode; dot?: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${BADGE_TONES[tone]}`}
    >
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function TrustedBadge() {
  return (
    <Badge tone="blue">
      <svg viewBox="0 0 20 20" className="h-3 w-3" aria-hidden="true">
        <path d="M10 2l2.2 4.6 5 .7-3.6 3.5.9 5L10 13.4 5.5 15.8l.9-5L2.8 7.3l5-.7z" fill="currentColor" />
      </svg>
      Trusted Lender
    </Badge>
  );
}

export function CategoryTile({ category, size = "md" }: { category: string | undefined; size?: "sm" | "md" }) {
  const style = categoryStyle(category);
  const dims = size === "sm" ? "h-8 w-8 text-base rounded-lg" : "h-11 w-11 text-xl rounded-xl";
  return (
    <span className={`grid shrink-0 place-items-center ${dims} ${style.tile}`} aria-hidden="true">
      {style.glyph}
    </span>
  );
}

export function CategoryLabel({ category }: { category: string }) {
  return <span className="text-xs font-medium uppercase tracking-wide text-stone-500">{capitalize(category)}</span>;
}

export function ErrorText({ message, id }: { message: string | null; id?: string }) {
  if (!message) return null;
  return (
    <p role="alert" id={id} className="text-sm text-red-700">
      {message}
    </p>
  );
}

export function CountBadge({ count, label }: { count: number; label: string }) {
  if (count <= 0) return null;
  return (
    <span
      className="ml-1.5 inline-grid min-w-5 place-items-center rounded-full bg-emerald-600 px-1.5 text-[11px] font-semibold leading-5 text-white"
      aria-label={label}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}
