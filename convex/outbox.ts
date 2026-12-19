/**
 * Delivery of outbox rows to the n8n "request notification" webhook.
 *
 * deliver (action) ── signed POST ──▶ n8n
 *    └─ recordAttempt (mutation): delivered | retry later | failed
 *
 * - 2xx → delivered.
 * - Network error, timeout, 408, 429, 5xx → retried with backoff
 *   (30s, 2m, 10m, 1h); after MAX_ATTEMPTS → failed.
 * - Other 4xx (e.g. 401 bad signature) → failed immediately: retrying a
 *   rejected request can't succeed and would only hide a config problem.
 * - Failed rows are listed on the Admin page, which can re-queue them.
 * - A cron sweeper re-schedules rows whose delivery action died mid-flight.
 *
 * Delivery is at-least-once; the payload's `eventId` lets n8n deduplicate.
 */
import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery, env } from "./_generated/server";
import { internal } from "./_generated/api";
import { signRequest } from "./lib/hmac";

export const MAX_ATTEMPTS = 5;
const BACKOFF_MS = [30_000, 120_000, 600_000, 3_600_000];
const REQUEST_TIMEOUT_MS = 10_000;
/** A pending row this overdue for an attempt is assumed orphaned and re-scheduled. */
const STALE_AFTER_MS = 5 * 60_000;

export const get = internalQuery({
  args: { outboxId: v.id("outbox") },
  handler: async (ctx, { outboxId }) => await ctx.db.get("outbox", outboxId),
});

type Outcome = { kind: "delivered" } | { kind: "retry" | "failed"; error: string };

export const deliver = internalAction({
  args: { outboxId: v.id("outbox") },
  returns: v.null(),
  handler: async (ctx, { outboxId }) => {
    const row = await ctx.runQuery(internal.outbox.get, { outboxId });
    if (!row || row.status !== "pending") return null;

    const url = env.N8N_NOTIFY_WEBHOOK_URL;
    const secret = env.CONVEX_TO_N8N_SECRET;
    let outcome: Outcome;
    if (!url || !secret) {
      outcome = { kind: "failed", error: "n8n webhook is not configured (N8N_NOTIFY_WEBHOOK_URL / CONVEX_TO_N8N_SECRET)." };
    } else {
      outcome = await post(url, secret, row.body);
    }
    await ctx.runMutation(internal.outbox.recordAttempt, { outboxId, ...toArgs(outcome) });
    return null;
  },
});

async function post(url: string, secret: string, body: string): Promise<Outcome> {
  const headers = await signRequest({ secret, method: "POST", path: new URL(url).pathname, body });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body,
      signal: controller.signal,
    });
    if (res.ok) return { kind: "delivered" };
    const retryable = res.status >= 500 || res.status === 408 || res.status === 429;
    return { kind: retryable ? "retry" : "failed", error: `n8n responded ${res.status}` };
  } catch (err) {
    const message = controller.signal.aborted ? "timed out" : String(err);
    return { kind: "retry", error: `Request failed: ${message}`.slice(0, 300) };
  } finally {
    clearTimeout(timer);
  }
}

function toArgs(outcome: Outcome) {
  return outcome.kind === "delivered"
    ? { outcome: "delivered" as const }
    : { outcome: outcome.kind, error: outcome.error };
}

export const recordAttempt = internalMutation({
  args: {
    outboxId: v.id("outbox"),
    outcome: v.union(v.literal("delivered"), v.literal("retry"), v.literal("failed")),
    error: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { outboxId, outcome, error }) => {
    const row = await ctx.db.get("outbox", outboxId);
    if (!row || row.status !== "pending") return null;

    const attempts = row.attempts + 1;
    const now = Date.now();
    if (outcome === "delivered") {
      await ctx.db.patch("outbox", outboxId, { status: "delivered", attempts, deliveredAt: now, lastError: undefined });
    } else if (outcome === "failed" || attempts >= MAX_ATTEMPTS) {
      await ctx.db.patch("outbox", outboxId, { status: "failed", attempts, lastError: error });
      console.error(`[outbox] ${row.type} ${outboxId} failed after ${attempts} attempt(s): ${error}`);
    } else {
      const delay = BACKOFF_MS[Math.min(attempts - 1, BACKOFF_MS.length - 1)];
      await ctx.db.patch("outbox", outboxId, { attempts, lastError: error, nextAttemptAt: now + delay });
      await ctx.scheduler.runAfter(delay, internal.outbox.deliver, { outboxId });
      console.warn(`[outbox] ${row.type} ${outboxId} attempt ${attempts} failed, retrying in ${delay / 1000}s: ${error}`);
    }
    return null;
  },
});

/** Cron: re-schedule pending rows whose delivery never ran to completion. */
export const sweepStale = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    const cutoff = Date.now() - STALE_AFTER_MS;
    const stale = await ctx.db
      .query("outbox")
      .withIndex("by_status_next", (q) => q.eq("status", "pending").lt("nextAttemptAt", cutoff))
      .take(50);
    for (const row of stale) {
      await ctx.db.patch("outbox", row._id, { nextAttemptAt: Date.now() });
      await ctx.scheduler.runAfter(0, internal.outbox.deliver, { outboxId: row._id });
    }
    return stale.length;
  },
});
