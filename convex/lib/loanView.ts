import type { Doc } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";
import { firstName, todayIso } from "./validation";

/** Shapes a loan for the UI, with the latest automation activity (bonus feature). */
export async function loanView(ctx: QueryCtx, loan: Doc<"loans">, today = todayIso()) {
  const [tool, owner, borrower, activity, lastDelivery] = await Promise.all([
    ctx.db.get("tools", loan.toolId),
    ctx.db.get("users", loan.ownerId),
    ctx.db.get("users", loan.borrowerId),
    ctx.db
      .query("automationEvents")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .order("desc")
      .take(5),
    ctx.db
      .query("outbox")
      .withIndex("by_loan", (q) => q.eq("loanId", loan._id))
      .order("desc")
      .first(),
  ]);
  return {
    _id: loan._id,
    _creationTime: loan._creationTime,
    status: loan.status,
    startDate: loan.startDate,
    endDate: loan.endDate,
    overdue: loan.status === "approved" && loan.endDate < today,
    tool: { _id: loan.toolId, name: tool?.name ?? "Removed tool", removed: tool?.status !== "active" },
    owner: { firstName: firstName(owner?.name ?? ""), trustedLender: owner?.trustedLender ?? false },
    borrower: { firstName: firstName(borrower?.name ?? "") },
    activity: activity.map((e) => ({
      kind: e.kind,
      channel: e.channel ?? null,
      occurredAt: e.occurredAt,
    })),
    /** Status of the most recent webhook to n8n for this loan, so failures are visible. */
    lastDelivery: lastDelivery
      ? { type: lastDelivery.type, status: lastDelivery.status, attempts: lastDelivery.attempts }
      : null,
  };
}
