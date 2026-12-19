"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorMessage } from "@/lib/convex-errors";
import { localToday } from "@/lib/format";

export function RequestDialog({
  tool,
  open,
  onOpenChange,
}: {
  tool: { _id: Id<"tools">; name: string } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const request = useMutation(api.loans.request);
  const [startDate, setStartDate] = useState(localToday());
  const [endDate, setEndDate] = useState(localToday(2));
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!tool) return;
    setPending(true);
    try {
      await request({ toolId: tool._id, startDate, endDate });
      toast.success(`Request sent. We'll let you know when the owner responds.`);
      onOpenChange(false);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Borrow {tool?.name}</DialogTitle>
            <DialogDescription>Pick the days you need it. The owner will approve or decline.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="start">From</Label>
              <Input id="start" type="date" required min={localToday()} value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  if (e.target.value > endDate) setEndDate(e.target.value);
                }} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="end">Until (inclusive)</Label>
              <Input id="end" type="date" required min={startDate} value={endDate}
                onChange={(e) => setEndDate(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              {pending ? "Sending…" : "Send request"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
