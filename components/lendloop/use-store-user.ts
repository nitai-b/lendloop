"use client";

import { useEffect, useState } from "react";
import { useConvexAuth, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";

/**
 * After Clerk signs the user in, make sure their Convex `users` row exists
 * before rendering anything that needs it (Convex's "store user" pattern).
 */
export function useStoreUser() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const store = useMutation(api.users.store);
  const [stored, setStored] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    store({}).then(() => !cancelled && setStored(true));
    return () => {
      cancelled = true;
      setStored(false);
    };
  }, [isAuthenticated, store]);

  return { isLoading: isLoading || (isAuthenticated && !stored), isAuthenticated };
}
