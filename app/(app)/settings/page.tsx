"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { useAction } from "@/components/lendloop/use-action";

export default function SettingsPage() {
  const me = useQuery(api.users.me);
  const setEmail = useMutation(api.users.setEmailNotifications);
  const { pending, run } = useAction();

  if (!me) return <Skeleton className="h-32" />;
  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <Card>
        <CardHeader>
          <CardTitle>Notifications</CardTitle>
          <CardDescription>
            Request updates and overdue reminders are posted to the LendLoop Discord with your first name only.
            Turn on email to also get them at {me.email ?? "your account email"}. Your address is only shared with
            our notification service if you opt in.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex items-center justify-between gap-4">
          <Label htmlFor="email-notifications">Email me notifications</Label>
          <Switch
            id="email-notifications"
            checked={me.emailNotifications}
            disabled={pending !== null}
            onCheckedChange={(enabled: boolean) =>
              run("email", () => setEmail({ enabled }), enabled ? "Email notifications on." : "Email notifications off.")
            }
          />
        </CardContent>
      </Card>
    </div>
  );
}
