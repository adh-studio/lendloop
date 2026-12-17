"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { useQuery } from "convex/react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { api } from "@/convex/_generated/api";
import { Logo } from "./Logo";
import { CountBadge } from "./ui";

const plural = (n: number, noun: string, rest: string) => `${n} ${noun}${n === 1 ? "" : "s"} ${rest}`;

type NavItem = { href: string; label: string; count?: number; countLabel?: string };

export function Header() {
  const pathname = usePathname();
  const me = useQuery(api.users.me);
  const counts = useQuery(api.loans.navCounts);

  const links: NavItem[] = [
    { href: "/tools", label: "Browse" },
    { href: "/my/listings", label: "My listings" },
    {
      href: "/my/requests",
      label: "My requests",
      count: counts?.myPending,
      countLabel: plural(counts?.myPending ?? 0, "request", "waiting for an answer"),
    },
    {
      href: "/my/incoming",
      label: "Incoming",
      count: counts?.incomingPending,
      countLabel: plural(counts?.incomingPending ?? 0, "request", "to answer"),
    },
  ];
  if (me?.role === "admin") links.push({ href: "/admin", label: "Admin" });

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-4 sm:px-6">
        <Link href="/" className="flex h-14 items-center rounded-lg" aria-label="LendLoop home">
          <Logo />
        </Link>
        <Show when="signed-in">
          <nav
            aria-label="Main"
            className="no-scrollbar order-3 -mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto border-t border-stone-100 px-4 py-2 text-sm md:order-none md:mx-0 md:w-auto md:border-0 md:p-0"
          >
            {links.map((link) => {
              const active = pathname.startsWith(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center whitespace-nowrap rounded-lg px-3 py-1.5 transition ${
                    active ? "bg-emerald-50 font-medium text-emerald-800" : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                  }`}
                >
                  {link.label}
                  {link.count !== undefined && <CountBadge count={link.count} label={link.countLabel ?? ""} />}
                </Link>
              );
            })}
          </nav>
        </Show>
        <div className="ml-auto flex h-14 items-center gap-3">
          <Show when="signed-in">
            {me?.role === "admin" && (
              <span className="hidden rounded-full bg-stone-900 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white sm:inline">
                Admin
              </span>
            )}
            <UserButton />
          </Show>
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button className="btn-primary">Sign in</button>
            </SignInButton>
          </Show>
        </div>
      </div>
    </header>
  );
}
