"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LoanCard } from "@/components/lendloop/loan-card";
import { useAction } from "@/components/lendloop/use-action";

export default function MyRequestsPage() {
  const loans = useQuery(api.loans.myRequests);
  const cancel = useMutation(api.loans.cancel);
  const { pending, run } = useAction();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">My requests</h1>
        <p className="text-muted-foreground">Things you&apos;ve asked to borrow.</p>
      </div>
      {loans === undefined ? (
        <Skeleton className="h-32" />
      ) : loans.length === 0 ? (
        <p className="text-muted-foreground py-12 text-center">No requests yet. Browse tools to borrow something.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {loans.map((loan) => (
            <LoanCard
              key={loan._id}
              loan={loan}
              perspective="borrower"
              actions={
                loan.status === "pending" && (
                  <Button size="sm" variant="outline" disabled={pending === loan._id}
                    onClick={() => run(loan._id, () => cancel({ loanId: loan._id }), "Request cancelled.")}>
                    Cancel request
                  </Button>
                )
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
