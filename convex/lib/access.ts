/**
 * Resource-level authorization rules, kept in one file so they are easy to
 * review (and to walk through in a code review).
 */
import type { Doc } from "../_generated/dataModel";
import { appError } from "./errors";

const isAdmin = (user: Doc<"users">) => user.role === "admin";

/** Editing a listing: its owner only (admins moderate by removing, not editing). */
export function assertCanEditTool(viewer: Doc<"users">, tool: Doc<"tools">) {
  if (tool.ownerId !== viewer._id) {
    throw appError("FORBIDDEN", "You can only edit your own listings.");
  }
}

/** Removing a listing: its owner, or any admin. */
export function assertCanRemoveTool(viewer: Doc<"users">, tool: Doc<"tools">) {
  if (tool.ownerId !== viewer._id && !isAdmin(viewer)) {
    throw appError("FORBIDDEN", "You can only remove your own listings.");
  }
}

/** Approve, decline, mark returned: the lender (tool owner) only. */
export function assertIsLender(viewer: Doc<"users">, loan: Doc<"loans">) {
  if (loan.ownerId !== viewer._id) {
    throw appError("FORBIDDEN", "Only the tool's owner can do that.");
  }
}

/** Cancel a request: the borrower only. */
export function assertIsBorrower(viewer: Doc<"users">, loan: Doc<"loans">) {
  if (loan.borrowerId !== viewer._id) {
    throw appError("FORBIDDEN", "Only the borrower can do that.");
  }
}
