"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { LoanList } from "@/components/LoanCard";
import { EmptyState, Loading, PageTitle } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/lib/useToday";

export default function MyRequestsPage() {
  const today = useToday();
  const loans = useQuery(api.loans.myRequests, { today });

  return (
    <main>
      <PageTitle title="My requests" subtitle="Things you asked to borrow, and where they stand." />
      {loans === undefined ? (
        <Loading />
      ) : loans.length === 0 ? (
        <EmptyState>
          No requests yet.{" "}
          <Link href="/tools" className="font-medium text-emerald-700 underline">
            Browse tools
          </Link>
        </EmptyState>
      ) : (
        <LoanList loans={loans} perspective="borrower" />
      )}
    </main>
  );
}
