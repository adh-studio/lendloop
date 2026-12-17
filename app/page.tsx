"use client";

import { Show, SignInButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import Link from "next/link";
import { CategoryTile, EmptyState, Skeleton } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import { capitalize } from "@/lib/format";

const STEPS = [
  {
    glyph: "📋",
    title: "List what sits in your garage",
    body: "Add the ladder you use twice a year. Name, category, condition, a short note. Edit or remove it any time.",
  },
  {
    glyph: "📅",
    title: "Request the dates you need",
    body: "Pick a range on the calendar. Booked days are greyed out, so you only ask for what can be a yes.",
  },
  {
    glyph: "🔔",
    title: "Let the reminders do the chasing",
    body: "Lenders are notified of new requests, borrowers of the answer, and overdue tools get a polite daily nudge.",
  },
];

export default function HomePage() {
  const tools = useQuery(api.tools.listPublic);
  const categories = tools ? new Set(tools.map((t) => t.category)).size : 0;

  return (
    <main>
      <section className="hero-glow relative mx-[calc(50%-50vw)] overflow-hidden px-4 pb-14 pt-14 sm:px-6 sm:pb-20 sm:pt-20">
        <div className="mx-auto max-w-3xl text-center">
          <p className="rise inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white/80 px-3 py-1 text-xs font-medium text-emerald-800 shadow-xs">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
            A tool-lending board for your neighborhood
          </p>
          <h1 className="rise mt-5 text-4xl font-semibold tracking-tight text-balance sm:text-6xl" style={{ animationDelay: "60ms" }}>
            Borrow what you need.{" "}
            <span className="bg-gradient-to-r from-emerald-700 to-teal-600 bg-clip-text text-transparent">
              Lend what you don&apos;t.
            </span>
          </h1>
          <p className="rise mx-auto mt-5 max-w-xl text-base text-stone-600 text-pretty sm:text-lg" style={{ animationDelay: "120ms" }}>
            Share the drill you use once a year, borrow the tile cutter you need for one weekend, and let automatic
            reminders handle the awkward follow-up.
          </p>
          <div className="rise mt-8 flex flex-wrap justify-center gap-3" style={{ animationDelay: "180ms" }}>
            <Show when="signed-out">
              <SignInButton mode="modal">
                <button className="btn-primary px-5 py-3 text-base">Sign in to lend or borrow</button>
              </SignInButton>
            </Show>
            <Show when="signed-in">
              <Link href="/tools" className="btn-primary px-5 py-3 text-base">
                Open the board
              </Link>
              <Link href="/my/listings" className="btn-secondary px-5 py-3 text-base">
                List a tool
              </Link>
            </Show>
            <a href="#how-it-works" className="btn-ghost px-4 py-3 text-base">
              How it works
            </a>
          </div>
          {tools && tools.length > 0 && (
            <p className="mt-6 text-sm text-stone-500">
              <strong className="font-semibold text-stone-800">{tools.length}</strong> tools ready to borrow across{" "}
              <strong className="font-semibold text-stone-800">{categories}</strong> categories
            </p>
          )}
        </div>
      </section>

      <section id="how-it-works" aria-labelledby="how-title" className="scroll-mt-20 py-10">
        <h2 id="how-title" className="text-center text-2xl font-semibold tracking-tight">
          How it works
        </h2>
        <ol className="mt-8 grid gap-4 sm:grid-cols-3">
          {STEPS.map((step, i) => (
            <li key={step.title} className="card relative">
              <span className="absolute right-4 top-4 text-xs font-semibold text-stone-300">0{i + 1}</span>
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-emerald-50 text-xl" aria-hidden="true">
                {step.glyph}
              </span>
              <h3 className="mt-4 font-semibold">{step.title}</h3>
              <p className="mt-1.5 text-sm text-stone-600">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="available-tools" className="py-10">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="available-tools" className="text-2xl font-semibold tracking-tight">
              Available in the neighborhood
            </h2>
            <p className="mt-1 text-sm text-stone-600">Live from the board. Sign in to see details and request dates.</p>
          </div>
        </div>
        {tools === undefined ? (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Loading tools">
            {Array.from({ length: 6 }, (_, i) => (
              <li key={i} className="card flex items-center gap-3">
                <Skeleton className="h-11 w-11 rounded-xl" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-1/4" />
                </div>
              </li>
            ))}
          </ul>
        ) : tools.length === 0 ? (
          <EmptyState title="No tools listed yet">Be the first to lend one.</EmptyState>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="public-tools">
            {tools.map((tool) => (
              <li key={tool._id} className="card flex items-center gap-3 transition hover:-translate-y-0.5 hover:shadow-md">
                <CategoryTile category={tool.category} />
                <div className="min-w-0">
                  <p className="truncate font-medium">{tool.name}</p>
                  <p className="text-xs text-stone-500">{capitalize(tool.category)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
