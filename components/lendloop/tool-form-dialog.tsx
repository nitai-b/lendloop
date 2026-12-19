"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  CONDITIONS,
  CONDITION_LABELS,
  LIMITS,
  type Category,
  type Condition,
} from "@/convex/lib/constants";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "./native-select";
import { errorMessage } from "@/lib/convex-errors";

export type ToolFormValues = {
  _id?: Id<"tools">;
  name: string;
  category: Category;
  condition: Condition;
  description: string;
};

const EMPTY: ToolFormValues = { name: "", category: "power_tools", condition: "good", description: "" };

/** Create or edit a listing. Limits mirror the server's, which re-validates everything. */
export function ToolFormDialog({
  initial,
  open,
  onOpenChange,
}: {
  initial: ToolFormValues | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {/* Keyed so the form resets whenever a different tool is opened. */}
        {open && <ToolForm key={initial?._id ?? "new"} initial={initial ?? EMPTY} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function ToolForm({ initial, onDone }: { initial: ToolFormValues; onDone: () => void }) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const [values, setValues] = useState(initial);
  const [pending, setPending] = useState(false);
  const set = <K extends keyof ToolFormValues>(key: K, value: ToolFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    try {
      const { _id, ...fields } = values;
      if (_id) await update({ toolId: _id, ...fields });
      else await create(fields);
      toast.success(_id ? "Listing updated." : "Your tool is listed!");
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{initial._id ? "Edit listing" : "List a tool"}</DialogTitle>
      </DialogHeader>
      <div className="space-y-1.5">
        <Label htmlFor="name">Name</Label>
        <Input id="name" required minLength={LIMITS.toolName.min} maxLength={LIMITS.toolName.max}
          placeholder="e.g. Cordless drill" value={values.name} onChange={(e) => set("name", e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label htmlFor="category">Category</Label>
          <NativeSelect id="category" value={values.category} onChange={(e) => set("category", e.target.value as Category)}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="condition">Condition</Label>
          <NativeSelect id="condition" value={values.condition} onChange={(e) => set("condition", e.target.value as Condition)}>
            {CONDITIONS.map((c) => <option key={c} value={c}>{CONDITION_LABELS[c]}</option>)}
          </NativeSelect>
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="description">Short description</Label>
        <Textarea id="description" required maxLength={LIMITS.description.max} rows={3}
          placeholder="What's included, any quirks, pickup notes…" value={values.description}
          onChange={(e) => set("description", e.target.value)} />
        <p className="text-muted-foreground text-right text-xs">
          {values.description.length}/{LIMITS.description.max}
        </p>
      </div>
      <DialogFooter>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : initial._id ? "Save" : "List tool"}</Button>
      </DialogFooter>
    </form>
  );
}
