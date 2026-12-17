"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { LoanSections } from "@/components/LoanSections";
import { EmptyState, PageTitle } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/lib/useToday";

export default function IncomingPage() {
  const today = useToday();
  const loans = useQuery(api.loans.incoming, { today });

  return (
    <main>
      <PageTitle title="Incoming requests" subtitle="Neighbors who want to borrow your tools. Approve, decline, or confirm a return." />
      <LoanSections
        loans={loans}
        perspective="owner"
        split={(all) => [
          {
            title: "Waiting for your answer",
            hint: "Approving one request automatically declines others for the same days.",
            loans: all.filter((l) => l.status === "pending"),
          },
          {
            title: "Lent out or booked",
            loans: all.filter((l) => l.status === "approved").sort((a, b) => Number(b.overdue) - Number(a.overdue)),
          },
          { title: "History", loans: all.filter((l) => !["pending", "approved"].includes(l.status)) },
        ]}
        empty={
          <EmptyState
            glyph="📭"
            title="No requests yet"
            action={
              <Link href="/my/listings?new=1" className="btn-primary">
                List a tool
              </Link>
            }
          >
            When a neighbor asks to borrow one of your tools, it shows up here and you get notified.
          </EmptyState>
        }
      />
    </main>
  );
}
