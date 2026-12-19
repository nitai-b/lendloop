/**
 * Data access for n8n. Internal only: reachable solely through the
 * HMAC-verified HTTP routes in `http.ts`, never from browsers.
 */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { LIMITS } from "./lib/constants";
import { daysBetween, firstName } from "./lib/validation";
import { automationKindValidator } from "./schema";

/** Unique key per outcome, so a failed attempt never blocks recording a later success. */
export const storedKey = (kind: string, idempotencyKey: string) => `${kind}:${idempotencyKey}`;
export const reminderKey = (loanId: string, date: string) => `remind:${loanId}:${date}`;

/**
 * Approved loans past their end date that haven't been reminded today.
 * Excluding already-reminded loans makes the daily run safe to re-run.
 * Minimal fields: borrower first name (+ email only if opted in), tool, dates.
 */
export const listOverdue = internalQuery({
  args: { today: v.string() },
  handler: async (ctx, { today }) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status_end", (q) => q.eq("status", "approved").lt("endDate", today))
      .take(200);
    const result = [];
    for (const loan of loans) {
      const key = reminderKey(loan._id, today);
      const alreadySent = await ctx.db
        .query("automationEvents")
        .withIndex("by_key", (q) => q.eq("idempotencyKey", storedKey("reminder_sent", key)))
        .unique();
      if (alreadySent) continue;
      const [tool, borrower] = await Promise.all([
        ctx.db.get("tools", loan.toolId),
        ctx.db.get("users", loan.borrowerId),
      ]);
      if (!tool || !borrower) continue;
      result.push({
        loanId: loan._id,
        idempotencyKey: key,
        toolName: tool.name,
        endDate: loan.endDate,
        daysOverdue: daysBetween(loan.endDate, today),
        borrower: {
          firstName: firstName(borrower.name),
          ...(borrower.emailNotifications && borrower.email ? { email: borrower.email } : {}),
        },
      });
    }
    return result;
  },
});

const KEY_PATTERN = /^[a-z]+:[A-Za-z0-9:_-]{1,200}$/;

/**
 * Idempotent write-back. Mutations are serializable transactions, so the
 * lookup-then-insert below can't race: a retried call with the same key is a
 * no-op that still returns success.
 */
export const record = internalMutation({
  args: {
    idempotencyKey: v.string(),
    kind: automationKindValidator,
    loanId: v.optional(v.string()),
    channel: v.optional(v.union(v.literal("discord"), v.literal("email"), v.literal("log"))),
    detail: v.optional(v.string()),
    n8nExecutionId: v.optional(v.string()),
  },
  returns: v.object({ duplicate: v.boolean() }),
  handler: async (ctx, args) => {
    if (!KEY_PATTERN.test(args.idempotencyKey)) throw new Error("Invalid idempotencyKey.");
    const key = storedKey(args.kind, args.idempotencyKey);
    const existing = await ctx.db
      .query("automationEvents")
      .withIndex("by_key", (q) => q.eq("idempotencyKey", key))
      .unique();
    if (existing) return { duplicate: true };

    const loanId = args.loanId ? ctx.db.normalizeId("loans", args.loanId) : null;
    if (args.loanId && !loanId) throw new Error("Unknown loanId.");

    await ctx.db.insert("automationEvents", {
      idempotencyKey: key,
      kind: args.kind,
      loanId: loanId ?? undefined,
      channel: args.channel,
      detail: args.detail?.slice(0, LIMITS.maxActivityDetail),
      n8nExecutionId: args.n8nExecutionId?.slice(0, 64),
      occurredAt: Date.now(),
    });
    return { duplicate: false };
  },
});
