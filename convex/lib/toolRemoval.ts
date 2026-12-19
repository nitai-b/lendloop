import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { enqueueLoanEvent } from "./outbox";

/**
 * Soft-deletes a listing and declines its pending requests (notifying each
 * borrower), all in one transaction. Approved loans are left alone: the tool
 * is physically with a borrower and still needs to come back.
 */
export async function removeToolAndDeclinePending(
  ctx: MutationCtx,
  tool: Doc<"tools">,
  removedBy: Id<"users">,
) {
  const now = Date.now();
  await ctx.db.patch("tools", tool._id, { status: "removed", removedAt: now, removedBy });
  const pending = await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", tool._id).eq("status", "pending"))
    .take(100);
  for (const loan of pending) {
    await ctx.db.patch("loans", loan._id, { status: "declined", decidedAt: now });
    await enqueueLoanEvent(ctx, "loan.declined", { ...loan, status: "declined", decidedAt: now });
  }
}
