import { ConvexError } from "convex/values";

type ErrorData = { code?: string; message?: string };

const FRIENDLY: Record<string, string> = {
  UNAUTHENTICATED: "Your session has expired. Please sign in again.",
  FORBIDDEN: "You don't have permission to do that. Only the lender (or an admin, for removals) can.",
  NOT_FOUND: "That item no longer exists. It may have just been removed.",
};

/** The error code sent by Convex (FORBIDDEN, INVALID, ...), if any. */
export function errorCode(error: unknown): string | undefined {
  if (error instanceof ConvexError && typeof error.data === "object" && error.data) {
    return (error.data as ErrorData).code;
  }
  return undefined;
}

/** Turns any thrown value into a short, user-facing sentence. */
export function errorMessage(error: unknown): string {
  if (error instanceof ConvexError) {
    const data = error.data as ErrorData | string;
    if (typeof data === "string") return data;
    // INVALID messages are written for users (business rules); the others
    // get a friendlier, consistent wording.
    if (data?.code && data.code !== "INVALID" && FRIENDLY[data.code]) return FRIENDLY[data.code];
    if (data?.message) return data.message;
  }
  if (error instanceof Error && /network|fetch|connection/i.test(error.message)) {
    return "Connection problem. Check your network and try again.";
  }
  return "Something went wrong. Please try again.";
}
