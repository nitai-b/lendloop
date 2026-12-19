import type { AuthConfig } from "convex/server";
import { env } from "./_generated/server";

// Convex validates every Clerk-issued JWT against this issuer and audience
// before `ctx.auth.getUserIdentity()` returns anything.
export default {
  providers: [
    {
      domain: env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
