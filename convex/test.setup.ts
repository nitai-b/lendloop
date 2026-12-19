/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";

// Every Convex module (incl. _generated) except tests and this setup file.
export const modules = import.meta.glob([
  "./**/*.ts",
  "./**/*.js",
  "!./**/*.test.ts",
  "!./**/*.d.ts",
  "!./test.setup.ts",
]);

export const N8N_TO_CONVEX_SECRET = "test-inbound-secret-0123456789abcdef0123456789";
export const CONVEX_TO_N8N_SECRET = "test-outbound-secret-0123456789abcdef012345678";
export const N8N_URL = "https://n8n.test/webhook/lendloop-request";

export function setup() {
  process.env.N8N_TO_CONVEX_SECRET = N8N_TO_CONVEX_SECRET;
  process.env.CONVEX_TO_N8N_SECRET = CONVEX_TO_N8N_SECRET;
  process.env.N8N_NOTIFY_WEBHOOK_URL = N8N_URL;
  return convexTest(schema, modules);
}

export type T = ReturnType<typeof setup>;

/** Signs in as a user (creating their row), optionally as admin. */
export async function signIn(
  t: T,
  name: string,
  opts: { admin?: boolean; emailNotifications?: boolean } = {},
) {
  const email = `${name.toLowerCase().replace(/\s+/g, ".")}@example.com`;
  const as = t.withIdentity({ name, email, subject: email });
  const userId = await as.mutation(api.users.store, {});
  if (opts.admin || opts.emailNotifications) {
    await t.run(async (ctx) => {
      await ctx.db.patch("users", userId, {
        ...(opts.admin ? { role: "admin" as const } : {}),
        ...(opts.emailNotifications ? { emailNotifications: true } : {}),
      });
    });
  }
  return { as, userId, email };
}

export async function createTool(as: Awaited<ReturnType<typeof signIn>>["as"], name = "Cordless drill") {
  return await as.mutation(api.tools.create, {
    name,
    category: "power_tools",
    condition: "good",
    description: "18V, two batteries.",
  });
}

/** ISO date `offset` days from today (UTC). */
export function day(offset: number): string {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
}

export async function outboxFor(t: T, loanId: Id<"loans">) {
  return await t.run(async (ctx) =>
    ctx.db.query("outbox").withIndex("by_loan", (q) => q.eq("loanId", loanId)).collect(),
  );
}
