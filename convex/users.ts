import { v } from "convex/values";
import { getViewer, identityMutation, publicQuery, userMutation } from "./lib/functions";
import { appError } from "./lib/errors";

/**
 * Upserts the caller's user row from their verified Clerk identity.
 * Called by the client right after sign-in (Convex's documented pattern).
 *
 * It runs before a user row exists, so it uses `identityMutation` (verified
 * Clerk identity only). Role and trust flags are never taken from the client.
 */
export const store = identityMutation({
  args: {},
  returns: v.id("users"),
  handler: async (ctx) => {
    const { identity } = ctx;

    const name =
      identity.name ?? identity.givenName ?? identity.nickname ?? identity.email?.split("@")[0] ?? "Neighbor";
    const email = identity.email;

    const existing = await ctx.db
      .query("users")
      .withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier))
      .unique();

    if (existing) {
      if (existing.name !== name || existing.email !== email) {
        await ctx.db.patch("users", existing._id, { name, email });
      }
      return existing._id;
    }

    return await ctx.db.insert("users", {
      tokenIdentifier: identity.tokenIdentifier,
      name,
      email,
      role: "user",
      trustedLender: false,
      emailNotifications: false,
    });
  },
});

/** The signed-in user's own profile (null when signed out or not stored yet). */
export const me = publicQuery({
  args: {},
  handler: async (ctx) => {
    const viewer = await getViewer(ctx);
    if (!viewer) return null;
    return {
      _id: viewer._id,
      name: viewer.name,
      email: viewer.email ?? null,
      role: viewer.role,
      trustedLender: viewer.trustedLender,
      emailNotifications: viewer.emailNotifications,
    };
  },
});

/** Opt in/out of email notifications. Only opted-in users' emails ever reach n8n. */
export const setEmailNotifications = userMutation({
  args: { enabled: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { enabled }) => {
    if (enabled && !ctx.viewer.email) {
      throw appError("INVALID_INPUT", "Add an email address to your account first.");
    }
    await ctx.db.patch("users", ctx.viewer._id, { emailNotifications: enabled });
    return null;
  },
});
