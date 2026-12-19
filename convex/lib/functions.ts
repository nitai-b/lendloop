/**
 * Function builders: the single place authentication and authorization start.
 *
 * Every public Convex function in this app is built from one of these instead
 * of the raw `query` / `mutation` from `_generated/server` (ESLint forbids the
 * raw imports elsewhere), so no endpoint can forget to check who is calling.
 *
 *   publicQuery       anyone, including signed-out visitors
 *   identityMutation  verified Clerk identity, user row may not exist yet
 *                     (only `users.store`, which creates that row)
 *   userQuery      signed-in user; `ctx.viewer` is their `users` row
 *   userMutation   "
 *   adminQuery     signed-in admin
 *   adminMutation  "
 *
 * Resource-level rules ("only the tool's owner may approve") live next to the
 * handlers, using the assert helpers in `./access.ts`.
 */
import {
  customMutation,
  customQuery,
  customCtx,
} from "convex-helpers/server/customFunctions";
import {
  mutation as rawMutation,
  query as rawQuery,
  type QueryCtx,
} from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { appError } from "./errors";

/** The caller's user row, or null if signed out / not yet stored. */
export async function getViewer(ctx: QueryCtx): Promise<Doc<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) return null;
  return await ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
    .unique();
}

export async function requireViewer(ctx: QueryCtx): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) throw appError("UNAUTHENTICATED", "Please sign in.");
  const viewer = await getViewer(ctx);
  // The client calls `users.store` right after sign-in; until then the row is missing.
  if (viewer === null) throw appError("UNAUTHENTICATED", "Account not set up yet.");
  return viewer;
}

export async function requireAdmin(ctx: QueryCtx): Promise<Doc<"users">> {
  const viewer = await requireViewer(ctx);
  if (viewer.role !== "admin") throw appError("FORBIDDEN", "Admins only.");
  return viewer;
}

export const publicQuery = rawQuery;

export const identityMutation = customMutation(
  rawMutation,
  customCtx(async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (identity === null) throw appError("UNAUTHENTICATED", "Please sign in.");
    return { identity };
  }),
);

export const userQuery = customQuery(
  rawQuery,
  customCtx(async (ctx) => ({ viewer: await requireViewer(ctx) })),
);

export const userMutation = customMutation(
  rawMutation,
  customCtx(async (ctx) => ({ viewer: await requireViewer(ctx) })),
);

export const adminQuery = customQuery(
  rawQuery,
  customCtx(async (ctx) => ({ viewer: await requireAdmin(ctx) })),
);

export const adminMutation = customMutation(
  rawMutation,
  customCtx(async (ctx) => ({ viewer: await requireAdmin(ctx) })),
);
