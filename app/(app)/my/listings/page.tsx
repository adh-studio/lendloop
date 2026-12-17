"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { AvailabilityBadge } from "@/components/AvailabilityBadge";
import { ToolForm, type ToolInput } from "@/components/ToolForm";
import { Badge, EmptyState, ErrorText, Loading, PageTitle } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { errorMessage } from "@/lib/errors";
import { capitalize } from "@/lib/format";
import { useToday } from "@/lib/useToday";

export default function MyListingsPage() {
  const today = useToday();
  const tools = useQuery(api.tools.mine, { today });
  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const removeTool = useMutation(api.tools.remove);
  const [editing, setEditing] = useState<Id<"tools"> | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleRemove(toolId: Id<"tools">, name: string) {
    if (!confirm(`Delete "${name}"? Pending requests will be declined.`)) return;
    setError(null);
    try {
      await removeTool({ toolId });
    } catch (err) {
      setError(errorMessage(err));
    }
  }

  return (
    <main>
      <PageTitle title="My listings" subtitle="Tools you are willing to lend." />

      <section className="card mb-8">
        <h2 className="mb-3 font-semibold">List a tool</h2>
        <ToolForm submitLabel="Add listing" onSubmit={(input: ToolInput) => createTool(input)} />
      </section>

      <ErrorText message={error} />
      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <EmptyState>You have not listed anything yet.</EmptyState>
      ) : (
        <div className="grid gap-3">
          {tools.map((tool) =>
            editing === tool._id ? (
              <div key={tool._id} className="card">
                <ToolForm
                  initial={{
                    name: tool.name,
                    category: tool.category,
                    condition: tool.condition,
                    description: tool.description,
                  }}
                  submitLabel="Save changes"
                  onCancel={() => setEditing(null)}
                  onSubmit={async (input) => {
                    await updateTool({ toolId: tool._id, ...input });
                    setEditing(null);
                  }}
                />
              </div>
            ) : (
              <article key={tool._id} className="card flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold">{tool.name}</h3>
                    <Badge>{capitalize(tool.category)}</Badge>
                  </div>
                  <p className="mt-1 text-xs text-stone-500">Condition: {tool.condition}</p>
                  <div className="mt-2">
                    <AvailabilityBadge availability={tool.availability} />
                  </div>
                </div>
                <div className="flex gap-2">
                  <button className="btn-secondary" onClick={() => setEditing(tool._id)}>
                    Edit
                  </button>
                  <button className="btn-danger" onClick={() => handleRemove(tool._id, tool.name)}>
                    Delete
                  </button>
                </div>
              </article>
            ),
          )}
        </div>
      )}
    </main>
  );
}
