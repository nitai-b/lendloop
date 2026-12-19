"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CATEGORIES, CATEGORY_LABELS, CONDITION_LABELS, type Category } from "@/convex/lib/constants";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AvailabilityBadge, CategoryBadge, TrustedBadge } from "@/components/lendloop/badges";
import { RequestDialog } from "@/components/lendloop/request-dialog";
import { errorMessage } from "@/lib/convex-errors";
import { cn } from "@/lib/utils";

export default function ToolsPage() {
  const [category, setCategory] = useState<Category | undefined>();
  const tools = useQuery(api.tools.list, { category });
  const me = useQuery(api.users.me);
  const removeAsAdmin = useMutation(api.admin.removeTool);
  const [requesting, setRequesting] = useState<{ _id: Id<"tools">; name: string } | null>(null);

  async function remove(toolId: Id<"tools">, name: string) {
    if (!confirm(`Remove "${name}" for everyone? Pending requests will be declined.`)) return;
    try {
      await removeAsAdmin({ toolId });
      toast.success("Listing removed.");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Browse tools</h1>
        <p className="text-muted-foreground">Borrow from your neighbors.</p>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
        {[undefined, ...CATEGORIES].map((c) => (
          <button
            key={c ?? "all"}
            onClick={() => setCategory(c)}
            aria-pressed={category === c}
            className={cn(
              "rounded-full border px-3 py-1 text-sm transition-colors",
              category === c ? "bg-foreground text-background" : "hover:bg-muted",
            )}
          >
            {c ? CATEGORY_LABELS[c] : "All"}
          </button>
        ))}
      </div>

      {tools === undefined ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-40" />)}
        </div>
      ) : tools.length === 0 ? (
        <p className="text-muted-foreground py-12 text-center">
          No tools {category ? `in ${CATEGORY_LABELS[category]} ` : ""}yet. Be the first to list one!
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
            <Card key={tool._id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle>{tool.name}</CardTitle>
                  <AvailabilityBadge availability={tool.availability} />
                </div>
                <CardDescription className="flex flex-wrap items-center gap-2">
                  <CategoryBadge category={tool.category} />
                  <span>{CONDITION_LABELS[tool.condition]}</span>
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1 space-y-3">
                <p className="text-sm">{tool.description}</p>
                <p className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                  {tool.isMine ? "Your listing" : `Lent by ${tool.owner.firstName}`}
                  {tool.owner.trustedLender && <TrustedBadge />}
                </p>
              </CardContent>
              {(!tool.isMine || me?.role === "admin") && (
                <CardFooter className="gap-2">
                  {!tool.isMine && (
                    <Button size="sm" onClick={() => setRequesting(tool)}>
                      Request to borrow
                    </Button>
                  )}
                  {me?.role === "admin" && (
                    <Button size="sm" variant="destructive" onClick={() => remove(tool._id, tool.name)}>
                      Remove
                    </Button>
                  )}
                </CardFooter>
              )}
            </Card>
          ))}
        </div>
      )}

      <RequestDialog tool={requesting} open={requesting !== null} onOpenChange={(o) => !o && setRequesting(null)} />
    </div>
  );
}
