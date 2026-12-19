import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { userMutation, userQuery } from "./lib/functions";
import { assertIsBorrower, assertIsLender } from "./lib/access";
import { appError } from "./lib/errors";
import { enqueueLoanEvent } from "./lib/outbox";
import { loanView } from "./lib/loanView";
import { rangesOverlap, validateDateRange } from "./lib/validation";

const MAX_LIST = 100;

/** Borrower asks to borrow a tool for a date range. */
export const request = userMutation({
  args: { toolId: v.id("tools"), startDate: v.string(), endDate: v.string() },
  returns: v.id("loans"),
  handler: async (ctx, { toolId, startDate, endDate }) => {
    validateDateRange(startDate, endDate);
    const tool = await ctx.db.get("tools", toolId);
    if (!tool || tool.status !== "active") throw appError("NOT_FOUND", "Tool not found.");
    if (tool.ownerId === ctx.viewer._id) {
      throw appError("INVALID_INPUT", "You can't borrow your own tool.");
    }

    const range = { startDate, endDate };
    if ((await approvedLoans(ctx, toolId)).some((l) => rangesOverlap(l, range))) {
      throw appError("CONFLICT", "The tool is already lent out for some of those dates.");
    }
    const myPending = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "pending"))
      .take(MAX_LIST);
    if (myPending.some((l) => l.borrowerId === ctx.viewer._id && rangesOverlap(l, range))) {
      throw appError("CONFLICT", "You already have a pending request for these dates.");
    }

    const loanId = await ctx.db.insert("loans", {
      toolId,
      borrowerId: ctx.viewer._id,
      ownerId: tool.ownerId,
      startDate,
      endDate,
      status: "pending",
    });
    await enqueueLoanEvent(ctx, "loan.requested", (await ctx.db.get("loans", loanId))!);
    return loanId;
  },
});

/** "My requests": loans where I'm the borrower. */
export const myRequests = userQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.viewer._id))
      .order("desc")
      .take(MAX_LIST);
    return await Promise.all(loans.map((l) => loanView(ctx, l)));
  },
});

/** "Incoming requests": loans on tools I own. */
export const incoming = userQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.viewer._id))
      .order("desc")
      .take(MAX_LIST);
    return await Promise.all(loans.map((l) => loanView(ctx, l)));
  },
});

/**
 * Lender approves. Runs as one transaction, so two concurrent approvals for
 * overlapping dates can't both succeed (Convex retries the loser, which then
 * sees the conflict). Overlapping pending requests are declined automatically.
 */
export const approve = userMutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await getLoan(ctx, loanId);
    assertIsLender(ctx.viewer, loan);
    assertStatus(loan, "pending");
    const tool = await ctx.db.get("tools", loan.toolId);
    if (!tool || tool.status !== "active") throw appError("CONFLICT", "This listing was removed.");
    if ((await approvedLoans(ctx, loan.toolId)).some((l) => rangesOverlap(l, loan))) {
      throw appError("CONFLICT", "You've already approved another loan for overlapping dates.");
    }

    const now = Date.now();
    await ctx.db.patch("loans", loanId, { status: "approved", decidedAt: now });
    await enqueueLoanEvent(ctx, "loan.approved", { ...loan, status: "approved", decidedAt: now });

    const competing = await ctx.db
      .query("loans")
      .withIndex("by_tool_status", (q) => q.eq("toolId", loan.toolId).eq("status", "pending"))
      .take(MAX_LIST);
    for (const other of competing) {
      if (other._id !== loanId && rangesOverlap(other, loan)) {
        await ctx.db.patch("loans", other._id, { status: "declined", decidedAt: now });
        await enqueueLoanEvent(ctx, "loan.declined", { ...other, status: "declined", decidedAt: now });
      }
    }
    return null;
  },
});

export const decline = userMutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await getLoan(ctx, loanId);
    assertIsLender(ctx.viewer, loan);
    assertStatus(loan, "pending");
    const now = Date.now();
    await ctx.db.patch("loans", loanId, { status: "declined", decidedAt: now });
    await enqueueLoanEvent(ctx, "loan.declined", { ...loan, status: "declined", decidedAt: now });
    return null;
  },
});

/** Borrower withdraws a request that hasn't been decided yet. */
export const cancel = userMutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await getLoan(ctx, loanId);
    assertIsBorrower(ctx.viewer, loan);
    assertStatus(loan, "pending");
    await ctx.db.patch("loans", loanId, { status: "cancelled" });
    await enqueueLoanEvent(ctx, "loan.cancelled", { ...loan, status: "cancelled" });
    return null;
  },
});

/** The lender confirms they got the tool back (the borrower saying so isn't enough). */
export const markReturned = userMutation({
  args: { loanId: v.id("loans") },
  returns: v.null(),
  handler: async (ctx, { loanId }) => {
    const loan = await getLoan(ctx, loanId);
    assertIsLender(ctx.viewer, loan);
    assertStatus(loan, "approved");
    const now = Date.now();
    await ctx.db.patch("loans", loanId, { status: "returned", returnedAt: now });
    await enqueueLoanEvent(ctx, "loan.returned", { ...loan, status: "returned", returnedAt: now });
    return null;
  },
});

// --- helpers ---------------------------------------------------------------

async function getLoan(ctx: QueryCtx, loanId: Id<"loans">) {
  const loan = await ctx.db.get("loans", loanId);
  if (!loan) throw appError("NOT_FOUND", "Request not found.");
  return loan;
}

function assertStatus(loan: Doc<"loans">, expected: Doc<"loans">["status"]) {
  if (loan.status !== expected) {
    throw appError("CONFLICT", `This request is already ${loan.status}.`);
  }
}

async function approvedLoans(ctx: QueryCtx, toolId: Id<"tools">) {
  return await ctx.db
    .query("loans")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", "approved"))
    .take(MAX_LIST);
}
