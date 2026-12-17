"use client";

import { useQuery } from "convex/react";
import { LoanList } from "@/components/LoanCard";
import { EmptyState, Loading, PageTitle } from "@/components/ui";
import { api } from "@/convex/_generated/api";
import { useToday } from "@/lib/useToday";

export default function IncomingPage() {
  const today = useToday();
  const loans = useQuery(api.loans.incoming, { today });

  const needsAnswer = loans?.filter((loan) => loan.status === "pending") ?? [];
  const out = loans?.filter((loan) => loan.status === "approved") ?? [];
  const past = loans?.filter((loan) => !["pending", "approved"].includes(loan.status)) ?? [];

  return (
    <main>
      <PageTitle title="Incoming requests" subtitle="Neighbors who want to borrow your tools." />
      {loans === undefined ? (
        <Loading />
      ) : loans.length === 0 ? (
        <EmptyState>No one has asked to borrow your tools yet.</EmptyState>
      ) : (
        <div className="grid gap-8">
          <Section title="Waiting for your answer" loans={needsAnswer} />
          <Section title="Currently lent or booked" loans={out} />
          <Section title="History" loans={past} />
        </div>
      )}
    </main>
  );
}

function Section({ title, loans }: { title: string; loans: Parameters<typeof LoanList>[0]["loans"] }) {
  if (loans.length === 0) return null;
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">
        {title} ({loans.length})
      </h2>
      <LoanList loans={loans} perspective="owner" />
    </section>
  );
}
