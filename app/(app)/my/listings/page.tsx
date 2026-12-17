"use client";

import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { AvailabilityBadge } from "@/components/AvailabilityBadge";
import { useFeedback } from "@/components/Feedback";
import { Modal } from "@/components/Modal";
import { ToolForm, type ToolInput } from "@/components/ToolForm";
import { CardSkeletons, CategoryTile, EmptyState, PageTitle } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { capitalize } from "@/lib/format";
import { useToday } from "@/lib/useToday";

type Editing = { mode: "new" } | { mode: "edit"; toolId: Id<"tools">; initial: ToolInput } | null;

/** Opens the "new listing" dialog when the page is reached with ?new=1. */
function OpenFromQuery({ onOpen }: { onOpen: () => void }) {
  const params = useSearchParams();
  const router = useRouter();
  const wantsNew = params.get("new") === "1";
  useEffect(() => {
    if (!wantsNew) return;
    onOpen();
    router.replace("/my/listings");
  }, [wantsNew, onOpen, router]);
  return null;
}

export default function MyListingsPage() {
  const today = useToday();
  const tools = useQuery(api.tools.mine, { today });
  const createTool = useMutation(api.tools.create);
  const updateTool = useMutation(api.tools.update);
  const removeTool = useMutation(api.tools.remove);
  const { confirm, attempt, toast } = useFeedback();
  const [editing, setEditing] = useState<Editing>(null);
  const openNew = useCallback(() => setEditing({ mode: "new" }), []);

  async function handleRemove(toolId: Id<"tools">, name: string, pending: number) {
    const ok = await confirm({
      title: `Delete "${name}"?`,
      body:
        pending > 0
          ? `It has ${pending} pending request${pending === 1 ? "" : "s"}. They will be declined and the borrowers notified.`
          : "It disappears from the board. Past loans stay in your history.",
      confirmLabel: "Delete listing",
    });
    if (ok) await attempt(() => removeTool({ toolId }), "Listing deleted", `"${name}" is no longer on the board.`);
  }

  return (
    <main>
      <Suspense fallback={null}>
        <OpenFromQuery onOpen={openNew} />
      </Suspense>
      <PageTitle
        title="My listings"
        subtitle="Tools you are willing to lend. Neighbors only see your first name."
        action={
          <button className="btn-primary" onClick={() => setEditing({ mode: "new" })}>
            <span aria-hidden="true">+</span> List a tool
          </button>
        }
      />

      {tools === undefined ? (
        <CardSkeletons count={3} />
      ) : tools.length === 0 ? (
        <EmptyState
          glyph="🪜"
          title="You have not listed anything yet"
          action={
            <button className="btn-primary" onClick={() => setEditing({ mode: "new" })}>
              List your first tool
            </button>
          }
        >
          The drill in the closet, the ladder in the garage: list it once, lend it all year.
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <article key={tool._id} className="card rise flex flex-col" data-testid="listing-card" aria-label={tool.name}>
              <div className="flex items-start gap-3">
                <CategoryTile category={tool.category} />
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold leading-snug">{tool.name}</h3>
                  <p className="text-xs text-stone-500">
                    {capitalize(tool.category)} · {capitalize(tool.condition)}
                  </p>
                </div>
              </div>
              {tool.description && <p className="mt-3 line-clamp-2 text-sm text-stone-600">{tool.description}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <AvailabilityBadge availability={tool.availability} />
              </div>
              {tool.pendingRequests > 0 && (
                <Link href="/my/incoming" className="mt-2 text-sm font-medium text-emerald-700 hover:underline">
                  {tool.pendingRequests} request{tool.pendingRequests === 1 ? "" : "s"} waiting for you
                </Link>
              )}
              <div className="mt-auto flex gap-2 pt-4">
                <button
                  className="btn-secondary flex-1"
                  onClick={() =>
                    setEditing({
                      mode: "edit",
                      toolId: tool._id,
                      initial: {
                        name: tool.name,
                        category: tool.category,
                        condition: tool.condition,
                        description: tool.description,
                      },
                    })
                  }
                >
                  Edit
                </button>
                <button className="btn-danger flex-1" onClick={() => handleRemove(tool._id, tool.name, tool.pendingRequests)}>
                  Delete
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.mode === "edit" ? "Edit listing" : "List a tool"}
        description={editing?.mode === "edit" ? undefined : "Neighbors see the name, category, condition and your note."}
      >
        {editing && (
          <ToolForm
            key={editing.mode === "edit" ? editing.toolId : "new"}
            initial={editing.mode === "edit" ? editing.initial : undefined}
            submitLabel={editing.mode === "edit" ? "Save changes" : "Add listing"}
            onCancel={() => setEditing(null)}
            onSubmit={async (input) => {
              if (editing.mode === "edit") {
                await updateTool({ toolId: editing.toolId, ...input });
                setEditing(null);
                toast("success", "Changes saved", `"${input.name}" is updated.`);
              } else {
                await createTool(input);
                setEditing(null);
                toast("success", "Tool listed", `"${input.name}" is now on the board.`);
              }
            }}
          />
        )}
      </Modal>
    </main>
  );
}
