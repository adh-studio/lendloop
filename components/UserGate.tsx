"use client";

import { SignInButton } from "@clerk/nextjs";
import { Authenticated, AuthLoading, Unauthenticated, useMutation } from "convex/react";
import { useEffect, useState, type ReactNode } from "react";
import { api } from "@/convex/_generated/api";
import { EmptyState, Loading } from "./ui";

/** Makes sure the Convex users row exists before rendering signed-in pages. */
function EnsureUser({ children }: { children: ReactNode }) {
  const storeUser = useMutation(api.users.store);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    storeUser()
      .then(() => !cancelled && setReady(true))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [storeUser]);

  if (failed) {
    return <p role="alert" className="py-12 text-center text-sm text-red-700">We could not load your profile. Please refresh the page.</p>;
  }
  return ready ? <>{children}</> : <Loading />;
}

export function UserGate({ children }: { children: ReactNode }) {
  return (
    <>
      <AuthLoading>
        <Loading />
      </AuthLoading>
      <Unauthenticated>
        <div className="mx-auto mt-16 max-w-md">
          <EmptyState
            glyph="👋"
            title="Sign in to see the board"
            action={
              <SignInButton mode="modal">
                <button className="btn-primary">Sign in to lend or borrow</button>
              </SignInButton>
            }
          >
            Tool details, owners and booking calendars are only visible to signed-in neighbors.
          </EmptyState>
        </div>
      </Unauthenticated>
      <Authenticated>
        <EnsureUser>{children}</EnsureUser>
      </Authenticated>
    </>
  );
}
