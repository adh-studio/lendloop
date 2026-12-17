"use client";

import type { ReactNode } from "react";
import { LoanList, type LoanView } from "./LoanCard";
import { CardSkeletons, SectionTitle } from "./ui";

export type LoanSection = { title: string; loans: LoanView[]; hint?: string };

/** Groups loan cards by status, hiding empty groups. */
export function LoanSections({
  loans,
  perspective,
  split,
  empty,
}: {
  loans: LoanView[] | undefined;
  perspective: "borrower" | "owner";
  split: (loans: LoanView[]) => LoanSection[];
  empty: ReactNode;
}) {
  if (loans === undefined) return <CardSkeletons count={4} layout="list" />;
  if (loans.length === 0) return <>{empty}</>;
  return (
    <div className="grid gap-10">
      {split(loans)
        .filter((section) => section.loans.length > 0)
        .map((section) => (
          <section key={section.title} aria-label={section.title}>
            <SectionTitle count={section.loans.length}>{section.title}</SectionTitle>
            {section.hint && <p className="-mt-1 mb-3 text-sm text-stone-500">{section.hint}</p>}
            <LoanList loans={section.loans} perspective={perspective} />
          </section>
        ))}
    </div>
  );
}

