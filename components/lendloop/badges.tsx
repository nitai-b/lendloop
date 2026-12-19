import { ShieldCheckIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CATEGORY_LABELS, type Category } from "@/convex/lib/constants";
import { dateRange } from "@/lib/format";
import type { Availability } from "@/convex/tools";

export function CategoryBadge({ category }: { category: Category }) {
  return <Badge variant="secondary">{CATEGORY_LABELS[category]}</Badge>;
}

export function TrustedBadge() {
  return (
    <Badge variant="outline" className="gap-1 border-emerald-600/40 text-emerald-700 dark:text-emerald-400">
      <ShieldCheckIcon /> Trusted Lender
    </Badge>
  );
}

export function AvailabilityBadge({ availability }: { availability: Availability }) {
  if (availability.status === "available") {
    return (
      <Badge variant="outline" className="border-emerald-600/40 text-emerald-700 dark:text-emerald-400">
        Available
      </Badge>
    );
  }
  return (
    <Badge variant={availability.overdue ? "destructive" : "outline"}>
      {availability.overdue ? "Overdue" : `On loan until ${dateRange(availability.until, availability.until)}`}
    </Badge>
  );
}

const STATUS_STYLE: Record<string, string> = {
  pending: "border-amber-500/40 text-amber-700 dark:text-amber-400",
  approved: "border-sky-500/40 text-sky-700 dark:text-sky-400",
  returned: "text-muted-foreground",
  declined: "text-muted-foreground",
  cancelled: "text-muted-foreground",
};

export function LoanStatusBadge({ status, overdue }: { status: string; overdue: boolean }) {
  if (overdue) return <Badge variant="destructive">Overdue</Badge>;
  const label = status === "approved" ? "On loan" : status[0].toUpperCase() + status.slice(1);
  return (
    <Badge variant="outline" className={STATUS_STYLE[status]}>
      {label}
    </Badge>
  );
}
