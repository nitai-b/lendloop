import { ConvexError } from "convex/values";

/**
 * Application errors carry a stable `code` the UI can branch on, plus a
 * human-readable message that is safe to show (never internal details).
 */
export type ErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_INPUT"
  | "CONFLICT";

export type AppErrorData = { code: ErrorCode; message: string };

export function appError(code: ErrorCode, message: string) {
  return new ConvexError<AppErrorData>({ code, message });
}
