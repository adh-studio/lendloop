"use client";

import { Show, SignInButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import Link from "next/link";
import { Badge, EmptyState, Loading } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import { capitalize } from "@/lib/format";

export default function HomePage() {
  const tools = useQuery(api.tools.listPublic);

  return (
    <main>
      <section className="py-14 text-center sm:py-20">
        <p className="text-sm font-medium uppercase tracking-widest text-emerald-700">LendLoop</p>
        <h1 className="mx-auto mt-3 max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">
          Borrow what you need. Lend what you don&apos;t.
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-stone-600">
          A tool-lending board for your neighborhood. List the ladder you use twice a year, borrow the tile cutter you
          need once, and let reminders handle the follow-up.
        </p>
        <div className="mt-8">
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button className="btn-primary px-5 py-2.5 text-base">Sign in to lend or borrow</button>
            </SignInButton>
          </Show>
          <Show when="signed-in">
            <Link href="/tools" className="btn-primary px-5 py-2.5 text-base">
              Open the board
            </Link>
          </Show>
        </div>
      </section>

      <section aria-labelledby="available-tools">
        <h2 id="available-tools" className="mb-4 text-lg font-semibold">
          Available in the neighborhood
        </h2>
        {tools === undefined ? (
          <Loading />
        ) : tools.length === 0 ? (
          <EmptyState>No tools listed yet. Be the first to lend one.</EmptyState>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {tools.map((tool) => (
              <li key={tool._id} className="card flex items-center justify-between gap-3">
                <span className="font-medium">{tool.name}</span>
                <Badge>{capitalize(tool.category)}</Badge>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
