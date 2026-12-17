"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { LoanSections } from "@/components/LoanSections";
import { EmptyState, PageTitle } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/lib/useToday";

export default function MyRequestsPage() {
  const today = useToday();
  const loans = useQuery(api.loans.myRequests, { today });

  return (
    <main>
      <PageTitle title="My requests" subtitle="Things you asked to borrow, and where they stand." />
      <LoanSections
        loans={loans}
        perspective="borrower"
        split={(all) => [
          { title: "Waiting for an answer", loans: all.filter((l) => l.status === "pending") },
          {
            title: "Approved",
            hint: "Return on time: an overdue tool gets a daily reminder.",
            loans: all.filter((l) => l.status === "approved").sort((a, b) => Number(b.overdue) - Number(a.overdue)),
          },
          { title: "History", loans: all.filter((l) => !["pending", "approved"].includes(l.status)) },
        ]}
        empty={
          <EmptyState
            glyph="🛠️"
            title="You have not asked for anything yet"
            action={
              <Link href="/tools" className="btn-primary">
                Browse tools
              </Link>
            }
          >
            Find a tool on the board and pick the days you need it.
          </EmptyState>
        }
      />
    </main>
  );
}
