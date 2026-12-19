"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Skeleton } from "@/components/ui/skeleton";
import { CategoryBadge } from "./badges";

/** Read-only, public: tool name and category only. The query itself returns nothing more. */
export function PublicToolList() {
  const tools = useQuery(api.tools.listPublic);
  if (tools === undefined) {
    return (
      <div className="grid gap-2 sm:grid-cols-2">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}
      </div>
    );
  }
  if (tools.length === 0) {
    return <p className="text-muted-foreground text-center">Nothing listed yet. Be the first!</p>;
  }
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {tools.map((tool, i) => (
        <li key={i} className="flex items-center justify-between gap-3 rounded-lg border px-4 py-3">
          <span className="font-medium">{tool.name}</span>
          <CategoryBadge category={tool.category} />
        </li>
      ))}
    </ul>
  );
}
