/** LendLoop mark: two linked rings, one for the lender and one for the borrower. */
export function LogoMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" className="fill-emerald-700" />
      <circle cx="12.5" cy="16" r="5.5" fill="none" stroke="white" strokeWidth="2.6" />
      <circle cx="19.5" cy="16" r="5.5" fill="none" stroke="#fcd34d" strokeWidth="2.6" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2 text-[17px] font-semibold tracking-tight">
      <LogoMark />
      <span>
        Lend<span className="text-emerald-700">Loop</span>
      </span>
    </span>
  );
}
