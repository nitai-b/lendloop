"use client";

import type { ReactNode } from "react";
import type { FunctionReturnType } from "convex/server";
import { BellIcon, MailIcon, MessageSquareIcon, TriangleAlertIcon } from "lucide-react";
import type { api } from "@/convex/_generated/api";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { LoanStatusBadge, TrustedBadge } from "./badges";
import { dateRange, relative } from "@/lib/format";

export type LoanView = FunctionReturnType<typeof api.loans.myRequests>[number];

const ACTIVITY_LABEL: Record<string, string> = {
  notification_sent: "Notification sent",
  notification_failed: "Notification failed",
  reminder_sent: "Reminder sent",
  reminder_failed: "Reminder failed",
  workflow_failed: "Automation failed",
};

const CHANNEL_LABEL: Record<string, string> = { discord: "Discord", email: "email" };

const CHANNEL_ICON = { discord: MessageSquareIcon, email: MailIcon, log: BellIcon } as const;

/** Recent automation activity on a loan, e.g. "Reminder sent 2 days ago". */
export function ActivityList({ loan }: { loan: LoanView }) {
  const failedDelivery = loan.lastDelivery?.status === "failed";
  if (loan.activity.length === 0 && !failedDelivery) return null;
  return (
    <ul className="text-muted-foreground space-y-1 text-xs">
      {failedDelivery && (
        <li className="text-destructive flex items-center gap-1.5">
          <TriangleAlertIcon className="size-3.5" /> Notification couldn&apos;t be delivered (an admin can retry it)
        </li>
      )}
      {loan.activity.map((a, i) => {
        const Icon = CHANNEL_ICON[a.channel ?? "log"];
        const failed = a.kind.endsWith("failed");
        return (
          <li key={i} className={`flex items-center gap-1.5 ${failed ? "text-destructive" : ""}`}>
            <Icon className="size-3.5" />
            {ACTIVITY_LABEL[a.kind]}
            {a.channel && a.channel !== "log" ? ` via ${CHANNEL_LABEL[a.channel]}` : ""} {relative(a.occurredAt)}
          </li>
        );
      })}
    </ul>
  );
}

export function LoanCard({
  loan,
  perspective,
  actions,
}: {
  loan: LoanView;
  perspective: "borrower" | "lender" | "admin";
  actions?: ReactNode;
}) {
  const who =
    perspective === "borrower" ? (
      <span className="flex items-center gap-2">
        from {loan.owner.firstName} {loan.owner.trustedLender && <TrustedBadge />}
      </span>
    ) : perspective === "lender" ? (
      <span>requested by {loan.borrower.firstName}</span>
    ) : (
      <span>
        {loan.borrower.firstName} borrowing from {loan.owner.firstName}
      </span>
    );

  return (
    <Card size="sm">
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className={loan.tool.removed ? "line-through" : undefined}>{loan.tool.name}</CardTitle>
            <div className="text-muted-foreground text-sm">{who}</div>
          </div>
          <LoanStatusBadge status={loan.status} overdue={loan.overdue} />
        </div>
      </CardHeader>
      <CardContent className="space-y-2">
        <div className="text-sm">{dateRange(loan.startDate, loan.endDate)}</div>
        <ActivityList loan={loan} />
      </CardContent>
      {actions && <CardFooter className="gap-2">{actions}</CardFooter>}
    </Card>
  );
}
