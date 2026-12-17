"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useState } from "react";
import { CategoryFilter } from "@/components/CategoryFilter";
import { ToolCard } from "@/components/ToolCard";
import { EmptyState, Loading, PageTitle } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import type { Category } from "@/convex/lib/constants";
import { useToday } from "@/lib/useToday";

export default function ToolsPage() {
  const today = useToday();
  const [category, setCategory] = useState<Category | undefined>();
  const tools = useQuery(api.tools.list, { today, category });
  const me = useQuery(api.users.me);

  return (
    <main>
      <PageTitle
        title="Browse tools"
        subtitle="Everything your neighbors are willing to lend."
        action={
          <Link href="/my/listings" className="btn-primary">
            List a tool
          </Link>
        }
      />
      <CategoryFilter value={category} onChange={setCategory} />
      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <EmptyState>Nothing in this category yet.</EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <ToolCard key={tool._id} tool={tool} isAdmin={me?.role === "admin"} />
          ))}
        </div>
      )}
    </main>
  );
}
