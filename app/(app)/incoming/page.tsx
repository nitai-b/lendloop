"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { LoanCard, type LoanView } from "@/components/lendloop/loan-card";
import { useAction } from "@/components/lendloop/use-action";

export default function IncomingPage() {
  const loans = useQuery(api.loans.incoming);
  const approve = useMutation(api.loans.approve);
  const decline = useMutation(api.loans.decline);
  const markReturned = useMutation(api.loans.markReturned);
  const { pending, run } = useAction();

  const actionsFor = (loan: LoanView) => {
    const busy = pending === loan._id;
    if (loan.status === "pending") {
      return (
        <>
          <Button size="sm" disabled={busy}
            onClick={() => run(loan._id, () => approve({ loanId: loan._id }), "Approved. The borrower will be notified.")}>
            Approve
          </Button>
          <Button size="sm" variant="outline" disabled={busy}
            onClick={() => run(loan._id, () => decline({ loanId: loan._id }), "Declined.")}>
            Decline
          </Button>
        </>
      );
    }
    if (loan.status === "approved") {
      return (
        <Button size="sm" variant="outline" disabled={busy}
          onClick={() => run(loan._id, () => markReturned({ loanId: loan._id }), "Marked as returned.")}>
          Mark returned
        </Button>
      );
    }
    return null;
  };

  const open = loans?.filter((l) => l.status === "pending" || l.status === "approved") ?? [];
  const past = loans?.filter((l) => l.status !== "pending" && l.status !== "approved") ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Incoming requests</h1>
        <p className="text-muted-foreground">Requests to borrow your tools.</p>
      </div>
      {loans === undefined ? (
        <Skeleton className="h-32" />
      ) : loans.length === 0 ? (
        <p className="text-muted-foreground py-12 text-center">No one has asked to borrow your tools yet.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {open.map((loan) => (
              <LoanCard key={loan._id} loan={loan} perspective="lender" actions={actionsFor(loan)} />
            ))}
          </div>
          {past.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-muted-foreground text-sm font-medium">History</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {past.map((loan) => <LoanCard key={loan._id} loan={loan} perspective="lender" />)}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
