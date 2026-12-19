import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { adminMutation, adminQuery } from "./lib/functions";
import { assertCanRemoveTool } from "./lib/access";
import { appError } from "./lib/errors";
import { loanView } from "./lib/loanView";
import { removeToolAndDeclinePending } from "./lib/toolRemoval";
import { roleValidator } from "./schema";

/** All loans, newest first. */
export const listLoans = adminQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db.query("loans").order("desc").take(200);
    return await Promise.all(loans.map((l) => loanView(ctx, l)));
  },
});

/** Users, for the Trusted Lender toggle. Admins see full names and emails. */
export const listUsers = adminQuery({
  args: {},
  handler: async (ctx) => {
    const users = await ctx.db.query("users").take(500);
    return users.map((u) => ({
      _id: u._id,
      name: u.name,
      email: u.email ?? null,
      role: u.role,
      trustedLender: u.trustedLender,
    }));
  },
});

export const setTrustedLender = adminMutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { userId, trusted }) => {
    const user = await ctx.db.get("users", userId);
    if (!user) throw appError("NOT_FOUND", "User not found.");
    await ctx.db.patch("users", userId, { trustedLender: trusted });
    await ctx.db.insert("auditLog", {
      actorId: ctx.viewer._id,
      action: "user.trusted_lender_set",
      targetId: userId,
      detail: String(trusted),
    });
    return null;
  },
});

/** Moderation: remove any listing, even one that's currently lent out. */
export const removeTool = adminMutation({
  args: { toolId: v.id("tools") },
  returns: v.null(),
  handler: async (ctx, { toolId }) => {
    const tool = await ctx.db.get("tools", toolId);
    if (!tool || tool.status !== "active") throw appError("NOT_FOUND", "Tool not found.");
    assertCanRemoveTool(ctx.viewer, tool);
    await removeToolAndDeclinePending(ctx, tool, ctx.viewer._id);
    await ctx.db.insert("auditLog", {
      actorId: ctx.viewer._id,
      action: "tool.removed_by_admin",
      targetId: toolId,
    });
    return null;
  },
});

/** Webhooks to n8n that gave up, so failures are never silent. */
export const failedDeliveries = adminQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("outbox")
      .withIndex("by_status_next", (q) => q.eq("status", "failed"))
      .order("desc")
      .take(50);
    const workflowFailures = await ctx.db
      .query("automationEvents")
      .withIndex("by_kind", (q) => q.eq("kind", "workflow_failed"))
      .order("desc")
      .take(20);
    return {
      outbox: rows.map((r) => ({
        _id: r._id,
        type: r.type,
        loanId: r.loanId,
        attempts: r.attempts,
        lastError: r.lastError ?? null,
        createdAt: r._creationTime,
      })),
      workflowFailures: workflowFailures.map((e) => ({
        _id: e._id,
        detail: e.detail ?? null,
        n8nExecutionId: e.n8nExecutionId ?? null,
        occurredAt: e.occurredAt,
      })),
    };
  },
});

export const retryDelivery = adminMutation({
  args: { outboxId: v.id("outbox") },
  returns: v.null(),
  handler: async (ctx, { outboxId }) => {
    const row = await ctx.db.get("outbox", outboxId);
    if (!row) throw appError("NOT_FOUND", "Delivery not found.");
    if (row.status !== "failed") throw appError("CONFLICT", "Only failed deliveries can be retried.");
    await ctx.db.patch("outbox", outboxId, {
      status: "pending",
      attempts: 0,
      nextAttemptAt: Date.now(),
    });
    await ctx.scheduler.runAfter(0, internal.outbox.deliver, { outboxId });
    await ctx.db.insert("auditLog", { actorId: ctx.viewer._id, action: "outbox.retried", targetId: outboxId });
    return null;
  },
});

/**
 * Operator-only: grant or revoke admin. Internal, so it can't be called from a
 * browser, only from the CLI or dashboard:
 *
 *   npx convex run admin:setRole '{"email":"you@example.com","role":"admin"}'
 */
export const setRole = internalMutation({
  args: { email: v.string(), role: roleValidator },
  returns: v.null(),
  handler: async (ctx, { email, role }) => {
    const user = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();
    if (!user) throw new Error(`No user with email ${email}. Sign in once first.`);
    await ctx.db.patch("users", user._id, { role });
    await ctx.db.insert("auditLog", { action: "user.role_set", targetId: user._id, detail: role });
    return null;
  },
});
