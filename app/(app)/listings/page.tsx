"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CONDITION_LABELS } from "@/convex/lib/constants";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { AvailabilityBadge, CategoryBadge } from "@/components/lendloop/badges";
import { ToolFormDialog, type ToolFormValues } from "@/components/lendloop/tool-form-dialog";
import { errorMessage } from "@/lib/convex-errors";

export default function ListingsPage() {
  const tools = useQuery(api.tools.mine);
  const remove = useMutation(api.tools.remove);
  const [editing, setEditing] = useState<ToolFormValues | null>(null);
  const [open, setOpen] = useState(false);

  const openForm = (values: ToolFormValues | null) => {
    setEditing(values);
    setOpen(true);
  };

  async function onDelete(toolId: Id<"tools">, name: string) {
    if (!confirm(`Delete "${name}"? Pending requests will be declined.`)) return;
    try {
      await remove({ toolId });
      toast.success("Listing deleted.");
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">My listings</h1>
          <p className="text-muted-foreground">Tools you&apos;re lending to the neighborhood.</p>
        </div>
        <Button onClick={() => openForm(null)}>
          <PlusIcon /> List a tool
        </Button>
      </div>

      {tools === undefined ? (
        <Skeleton className="h-32" />
      ) : tools.length === 0 ? (
        <p className="text-muted-foreground py-12 text-center">You haven&apos;t listed anything yet.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {tools.map((tool) => (
            <Card key={tool._id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <CardTitle>{tool.name}</CardTitle>
                  <AvailabilityBadge availability={tool.availability} />
                </div>
                <CardDescription className="flex items-center gap-2">
                  <CategoryBadge category={tool.category} /> {CONDITION_LABELS[tool.condition]}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex-1 text-sm">{tool.description}</CardContent>
              <CardFooter className="gap-2">
                <Button size="sm" variant="outline" onClick={() =>
                    openForm({
                      _id: tool._id,
                      name: tool.name,
                      category: tool.category,
                      condition: tool.condition,
                      description: tool.description,
                    })
                  }>Edit</Button>
                <Button size="sm" variant="ghost" onClick={() => onDelete(tool._id, tool.name)}>Delete</Button>
              </CardFooter>
            </Card>
          ))}
        </div>
      )}

      <ToolFormDialog initial={editing} open={open} onOpenChange={setOpen} />
    </div>
  );
}
