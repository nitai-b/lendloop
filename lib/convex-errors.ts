import { ConvexError } from "convex/values";
import type { AppErrorData } from "@/convex/lib/errors";

/** A safe, user-facing message for any error thrown by a Convex function. */
export function errorMessage(err: unknown): string {
  if (err instanceof ConvexError) {
    const data = err.data as Partial<AppErrorData> | string;
    if (typeof data === "string") return data;
    if (data?.message) return data.message;
  }
  return "Something went wrong. Please try again.";
}
