import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { literals } from "convex-helpers/validators";
import {
  AUTOMATION_KINDS,
  CATEGORIES,
  CONDITIONS,
  LOAN_STATUSES,
} from "./lib/constants";

export const categoryValidator = literals(...CATEGORIES);
export const conditionValidator = literals(...CONDITIONS);
export const loanStatusValidator = literals(...LOAN_STATUSES);
export const automationKindValidator = literals(...AUTOMATION_KINDS);
export const roleValidator = literals("user", "admin");

export const outboxEventTypeValidator = literals(
  "loan.requested",
  "loan.approved",
  "loan.declined",
  "loan.cancelled",
  "loan.returned",
);

export default defineSchema({
  /**
   * One row per Clerk user, created on first sign-in by `users.store`.
   * `role` lives here (not in Clerk) because Convex is where it's enforced.
   */
  users: defineTable({
    tokenIdentifier: v.string(), // issuer + subject from the verified Clerk JWT
    name: v.string(),
    email: v.optional(v.string()),
    role: roleValidator,
    trustedLender: v.boolean(),
    /** Opt-in: only then is the user's email ever sent to n8n. */
    emailNotifications: v.boolean(),
  })
    .index("by_token", ["tokenIdentifier"])
    .index("by_email", ["email"]),

  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: categoryValidator,
    condition: conditionValidator,
    description: v.string(),
    /** Soft delete keeps loan history intact and auditable. */
    status: literals("active", "removed"),
    removedAt: v.optional(v.number()),
    removedBy: v.optional(v.id("users")),
  })
    .index("by_status_category", ["status", "category"])
    .index("by_owner_status", ["ownerId", "status"]),

  /** A borrow request; approval turns it into a loan. */
  loans: defineTable({
    toolId: v.id("tools"),
    borrowerId: v.id("users"),
    ownerId: v.id("users"), // denormalized from the tool for the "Incoming" index
    startDate: v.string(), // YYYY-MM-DD, inclusive
    endDate: v.string(), // YYYY-MM-DD, inclusive
    status: loanStatusValidator,
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_borrower", ["borrowerId"])
    .index("by_owner", ["ownerId"])
    .index("by_tool_status", ["toolId", "status"])
    .index("by_status_end", ["status", "endDate"]),

  /**
   * Transactional outbox for Convex → n8n webhooks. Rows are written in the
   * same transaction as the loan change, then delivered (with retries) by a
   * scheduled action. Nothing is lost if n8n is down.
   */
  outbox: defineTable({
    type: outboxEventTypeValidator,
    loanId: v.id("loans"),
    /** The exact JSON body that will be signed and sent (already minimized). */
    body: v.string(),
    status: literals("pending", "delivered", "failed"),
    attempts: v.number(),
    nextAttemptAt: v.number(),
    lastError: v.optional(v.string()),
    deliveredAt: v.optional(v.number()),
  })
    .index("by_status_next", ["status", "nextAttemptAt"])
    .index("by_loan", ["loanId"]),

  /** What n8n did, reported back via signed, idempotent write-backs. */
  automationEvents: defineTable({
    idempotencyKey: v.string(), // unique: enforced in `automation.record`
    kind: automationKindValidator,
    loanId: v.optional(v.id("loans")),
    channel: v.optional(literals("discord", "email", "log")),
    detail: v.optional(v.string()),
    n8nExecutionId: v.optional(v.string()),
    occurredAt: v.number(),
  })
    .index("by_key", ["idempotencyKey"])
    .index("by_loan", ["loanId"])
    .index("by_kind", ["kind"]),

  /** Who did what with elevated privileges. */
  auditLog: defineTable({
    actorId: v.optional(v.id("users")), // absent = CLI / dashboard (operator)
    action: literals(
      "tool.removed_by_admin",
      "user.trusted_lender_set",
      "user.role_set",
      "outbox.retried",
    ),
    targetId: v.string(),
    detail: v.optional(v.string()),
  }),
});
