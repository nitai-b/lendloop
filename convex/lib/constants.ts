/**
 * Domain constants shared by Convex functions and the Next.js UI.
 * Keep this file free of server-only imports so the browser can import it.
 */

export const CATEGORIES = [
  "power_tools",
  "hand_tools",
  "garden",
  "kitchen",
  "camping",
  "cleaning",
  "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  power_tools: "Power tools",
  hand_tools: "Hand tools",
  garden: "Garden",
  kitchen: "Kitchen",
  camping: "Camping",
  cleaning: "Cleaning",
  other: "Other",
};

export const CONDITIONS = ["new", "good", "fair", "worn"] as const;
export type Condition = (typeof CONDITIONS)[number];

export const CONDITION_LABELS: Record<Condition, string> = {
  new: "Like new",
  good: "Good",
  fair: "Fair",
  worn: "Well used",
};

/**
 * Loan lifecycle. A borrow request *is* a loan record; approval turns it into
 * an active loan. "Overdue" is derived (approved + endDate in the past), never
 * stored, so it can't drift out of sync.
 *
 *   pending ──approve──▶ approved ──markReturned──▶ returned
 *      │                    
 *      ├──decline──▶ declined
 *      └──cancel───▶ cancelled
 */
export const LOAN_STATUSES = [
  "pending",
  "approved",
  "declined",
  "cancelled",
  "returned",
] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

/** Activity that n8n reports back to Convex (shown on each loan). */
export const AUTOMATION_KINDS = [
  "notification_sent",
  "notification_failed",
  "reminder_sent",
  "reminder_failed",
  "workflow_failed",
] as const;
export type AutomationKind = (typeof AUTOMATION_KINDS)[number];

export const LIMITS = {
  toolName: { min: 2, max: 80 },
  description: { min: 1, max: 500 },
  maxLoanDays: 30,
  maxActivityDetail: 300,
} as const;
