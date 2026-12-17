/**
 * Clerk test users. The "+clerk_test" suffix marks them as test identities on
 * a development instance (verification code 424242, no real email is sent).
 * `npx convex run seed:reset` removes their Convex rows again.
 */
export const USERS = {
  lender: { email: "lendloop-lena+clerk_test@example.com", firstName: "Lena" },
  borrower: { email: "lendloop-bo+clerk_test@example.com", firstName: "Bo" },
  admin: { email: "lendloop-ada+clerk_test@example.com", firstName: "Ada" },
} as const;

export type UserKey = keyof typeof USERS;
