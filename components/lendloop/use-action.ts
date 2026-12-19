"use client";

import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/lib/convex-errors";

/** Runs a mutation with a pending flag and success/error toasts. */
export function useAction() {
  const [pending, setPending] = useState<string | null>(null);
  async function run(key: string, fn: () => Promise<unknown>, success: string) {
    setPending(key);
    try {
      await fn();
      toast.success(success);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPending(null);
    }
  }
  return { pending, run };
}
