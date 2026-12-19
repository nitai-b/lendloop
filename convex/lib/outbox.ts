import type { Doc } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Infer } from "convex/values";
import type { outboxEventTypeValidator } from "../schema";
import { firstName } from "./validation";

export type OutboxEventType = Infer<typeof outboxEventTypeValidator>;

/** Who each event is for: the lender hears about new/cancelled requests, the borrower about decisions. */
const RECIPIENT: Record<OutboxEventType, "owner" | "borrower"> = {
  "loan.requested": "owner",
  "loan.cancelled": "owner",
  "loan.approved": "borrower",
  "loan.declined": "borrower",
  "loan.returned": "borrower",
};

/**
 * The full webhook body n8n receives. Deliberately minimal: first names, the
 * tool name and dates. An email address is included only when the recipient
 * opted in to email; no user ids, descriptions or other people's contact data.
 */
export type NotificationPayload = {
  eventId: string;
  type: OutboxEventType;
  occurredAt: string;
  loan: { id: string; status: Doc<"loans">["status"]; startDate: string; endDate: string };
  tool: { name: string };
  recipient: { role: "owner" | "borrower"; firstName: string; email?: string };
  counterparty: { firstName: string };
};

/**
 * Records a webhook to send, in the caller's transaction, and schedules its
 * delivery. Because `scheduler.runAfter` is transactional, the job exists if
 * and only if the loan change commits: no lost or phantom notifications.
 */
export async function enqueueLoanEvent(
  ctx: MutationCtx,
  type: OutboxEventType,
  loan: Doc<"loans">,
) {
  const [tool, owner, borrower] = await Promise.all([
    ctx.db.get("tools", loan.toolId),
    ctx.db.get("users", loan.ownerId),
    ctx.db.get("users", loan.borrowerId),
  ]);
  if (!tool || !owner || !borrower) throw new Error("Loan references missing records.");

  const recipientRole = RECIPIENT[type];
  const recipient = recipientRole === "owner" ? owner : borrower;
  const counterparty = recipientRole === "owner" ? borrower : owner;

  const now = Date.now();
  const outboxId = await ctx.db.insert("outbox", {
    type,
    loanId: loan._id,
    body: "",
    status: "pending",
    attempts: 0,
    nextAttemptAt: now,
  });

  const payload: NotificationPayload = {
    eventId: outboxId,
    type,
    occurredAt: new Date(now).toISOString(),
    loan: { id: loan._id, status: loan.status, startDate: loan.startDate, endDate: loan.endDate },
    tool: { name: tool.name },
    recipient: {
      role: recipientRole,
      firstName: firstName(recipient.name),
      ...(recipient.emailNotifications && recipient.email ? { email: recipient.email } : {}),
    },
    counterparty: { firstName: firstName(counterparty.name) },
  };

  await ctx.db.patch("outbox", outboxId, { body: JSON.stringify(payload) });
  await ctx.scheduler.runAfter(0, internal.outbox.deliver, { outboxId });
  return outboxId;
}
