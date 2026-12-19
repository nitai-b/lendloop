import { Suspense } from "react";
import Link from "next/link";
import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { Button } from "@/components/ui/button";
import { PublicToolList } from "@/components/lendloop/public-tool-list";
import { ThemeToggle } from "@/components/lendloop/theme-toggle";

export default function Home() {
  return (
    <div className="flex min-h-full flex-col">
      <header className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-4">
        <span className="font-semibold tracking-tight">LendLoop</span>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Suspense>
            <Show when="signed-in">
              <UserButton />
            </Show>
          </Suspense>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 space-y-12 px-4 py-16">
        <section className="space-y-5 text-center">
          <h1 className="text-5xl font-semibold tracking-tight">LendLoop</h1>
          <p className="text-muted-foreground text-xl">Borrow what you need. Lend what you don&apos;t.</p>
          <Suspense fallback={<div className="h-10" />}>
            <Show when="signed-out">
              <SignInButton mode="modal" forceRedirectUrl="/tools">
                <Button size="lg">Sign in to lend or borrow</Button>
              </SignInButton>
            </Show>
            <Show when="signed-in">
              <Button size="lg" nativeButton={false} render={<Link href="/tools" />}>
                Go to your neighborhood
              </Button>
            </Show>
          </Suspense>
        </section>

        <section className="space-y-4">
          <h2 className="text-muted-foreground text-center text-sm font-medium tracking-wide uppercase">
            Available now
          </h2>
          <PublicToolList />
        </section>
      </main>
    </div>
  );
}
