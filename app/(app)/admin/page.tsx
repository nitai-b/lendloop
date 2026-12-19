"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { LoanCard } from "@/components/lendloop/loan-card";
import { useAction } from "@/components/lendloop/use-action";
import { relative } from "@/lib/format";

/** Admin console. The UI is hidden from non-admins, and every query below throws for them anyway. */
export default function AdminPage() {
  const me = useQuery(api.users.me);
  if (me === undefined) return <Skeleton className="h-32" />;
  if (me?.role !== "admin") return <p className="text-muted-foreground py-12 text-center">Admins only.</p>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
      <Tabs defaultValue="loans">
        <TabsList>
          <TabsTrigger value="loans">All loans</TabsTrigger>
          <TabsTrigger value="users">Lenders</TabsTrigger>
          <TabsTrigger value="automation">Automation health</TabsTrigger>
        </TabsList>
        <TabsContent value="loans" className="pt-4"><AllLoans /></TabsContent>
        <TabsContent value="users" className="pt-4"><Users /></TabsContent>
        <TabsContent value="automation" className="pt-4"><Automation /></TabsContent>
      </Tabs>
    </div>
  );
}

function AllLoans() {
  const loans = useQuery(api.admin.listLoans);
  if (!loans) return <Skeleton className="h-32" />;
  if (loans.length === 0) return <p className="text-muted-foreground">No loans yet.</p>;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {loans.map((loan) => <LoanCard key={loan._id} loan={loan} perspective="admin" />)}
    </div>
  );
}

function Users() {
  const users = useQuery(api.admin.listUsers);
  const setTrusted = useMutation(api.admin.setTrustedLender);
  const { pending, run } = useAction();
  if (!users) return <Skeleton className="h-32" />;
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Name</TableHead>
          <TableHead>Email</TableHead>
          <TableHead>Role</TableHead>
          <TableHead className="text-right">Trusted Lender</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {users.map((u) => (
          <TableRow key={u._id}>
            <TableCell>{u.name}</TableCell>
            <TableCell className="text-muted-foreground">{u.email}</TableCell>
            <TableCell>{u.role === "admin" ? <Badge>Admin</Badge> : "User"}</TableCell>
            <TableCell className="text-right">
              <Switch
                aria-label={`Trusted Lender: ${u.name}`}
                checked={u.trustedLender}
                disabled={pending === u._id}
                onCheckedChange={(trusted: boolean) =>
                  run(u._id, () => setTrusted({ userId: u._id, trusted }), trusted ? `${u.name} is a Trusted Lender.` : "Updated.")
                }
              />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function Automation() {
  const data = useQuery(api.admin.failedDeliveries);
  const retry = useMutation(api.admin.retryDelivery);
  const { pending, run } = useAction();
  if (!data) return <Skeleton className="h-32" />;
  return (
    <div className="space-y-8">
      <section className="space-y-2">
        <h2 className="font-medium">Failed webhooks to n8n</h2>
        {data.outbox.length === 0 ? (
          <p className="text-muted-foreground text-sm">None. All notifications were delivered.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Event</TableHead>
                <TableHead>Attempts</TableHead>
                <TableHead>Last error</TableHead>
                <TableHead>Created</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.outbox.map((row) => (
                <TableRow key={row._id}>
                  <TableCell className="font-mono text-xs">{row.type}</TableCell>
                  <TableCell>{row.attempts}</TableCell>
                  <TableCell className="max-w-xs truncate text-xs" title={row.lastError ?? ""}>{row.lastError}</TableCell>
                  <TableCell className="text-muted-foreground text-xs">{relative(row.createdAt)}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant="outline" disabled={pending === row._id}
                      onClick={() => run(row._id, () => retry({ outboxId: row._id }), "Re-queued.")}>
                      Retry
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
      <section className="space-y-2">
        <h2 className="font-medium">Failed n8n runs</h2>
        {data.workflowFailures.length === 0 ? (
          <p className="text-muted-foreground text-sm">None reported by the n8n error workflow.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {data.workflowFailures.map((f) => (
              <li key={f._id}>
                <span className="text-muted-foreground">{relative(f.occurredAt)}</span>: {f.detail}
                {f.n8nExecutionId && <span className="text-muted-foreground"> (execution {f.n8nExecutionId})</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
