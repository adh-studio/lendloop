import type { AuthConfig } from "convex/server";

// Clerk issues the JWT, Convex verifies it. Set CLERK_JWT_ISSUER_DOMAIN in the
// Convex deployment (npx convex env set ...), never in the Next.js bundle.
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
