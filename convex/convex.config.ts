import { defineApp } from "convex/server";
import { v } from "convex/values";

// Declaring env vars here gives typed `env.X` access in functions and makes
// `convex dev` / `convex deploy` fail fast if a required variable is missing.
// Values are set per deployment with `npx convex env set NAME value`.
const app = defineApp({
  env: {
    // Clerk "Frontend API URL" (issuer of the JWTs Convex accepts).
    CLERK_JWT_ISSUER_DOMAIN: v.string(),

    // n8n integration. Optional so the app runs before n8n is wired up;
    // outbound deliveries are marked failed (visibly) until they're set.
    /** Production URL of the n8n "request notification" Webhook node. */
    N8N_NOTIFY_WEBHOOK_URL: v.optional(v.string()),
    /** Signs Convex → n8n webhooks (n8n verifies with the same secret). */
    CONVEX_TO_N8N_SECRET: v.optional(v.string()),
    /** Verifies n8n → Convex HTTP calls. Different secret: least privilege per direction. */
    N8N_TO_CONVEX_SECRET: v.optional(v.string()),
  },
});

export default app;
