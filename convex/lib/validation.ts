import { LIMITS } from "./constants";
import { appError } from "./errors";

/** Trims and length-checks user-supplied text. */
export function cleanText(
  value: string,
  field: string,
  { min, max }: { min: number; max: number },
): string {
  const trimmed = value.trim();
  if (trimmed.length < min || trimmed.length > max) {
    throw appError(
      "INVALID_INPUT",
      `${field} must be between ${min} and ${max} characters.`,
    );
  }
  return trimmed;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Parses a calendar date ("YYYY-MM-DD") as UTC midnight, rejecting nonsense like 2026-02-31. */
export function parseIsoDate(value: string, field: string): number {
  if (!ISO_DATE.test(value)) {
    throw appError("INVALID_INPUT", `${field} must be a date (YYYY-MM-DD).`);
  }
  const ms = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== value) {
    throw appError("INVALID_INPUT", `${field} is not a valid date.`);
  }
  return ms;
}

/** Today's calendar date in UTC. All loan dates are calendar dates, compared as strings. */
export function todayIso(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Whole days between two ISO dates (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

/**
 * Validates a requested borrowing window. The start may be "yesterday" in UTC
 * to tolerate users whose local date is behind UTC.
 */
export function validateDateRange(startDate: string, endDate: string, nowMs = Date.now()) {
  const start = parseIsoDate(startDate, "Start date");
  const end = parseIsoDate(endDate, "End date");
  if (end < start) {
    throw appError("INVALID_INPUT", "End date must be on or after the start date.");
  }
  if (start < Date.parse(`${todayIso(nowMs)}T00:00:00Z`) - DAY_MS) {
    throw appError("INVALID_INPUT", "Start date can't be in the past.");
  }
  if ((end - start) / DAY_MS + 1 > LIMITS.maxLoanDays) {
    throw appError(
      "INVALID_INPUT",
      `Loans can be at most ${LIMITS.maxLoanDays} days.`,
    );
  }
}

/** Inclusive date ranges overlap. ISO dates compare correctly as strings. */
export function rangesOverlap(
  a: { startDate: string; endDate: string },
  b: { startDate: string; endDate: string },
): boolean {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

/** First name only: the minimum other people (and n8n) need to see. */
export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || "Neighbor";
}
