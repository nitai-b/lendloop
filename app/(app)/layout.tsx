"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "convex/react";
import { SignInButton, UserButton } from "@clerk/nextjs";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ThemeToggle } from "@/components/lendloop/theme-toggle";
import { useStoreUser } from "@/components/lendloop/use-store-user";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/tools", label: "Browse tools" },
  { href: "/listings", label: "My listings" },
  { href: "/requests", label: "My requests" },
  { href: "/incoming", label: "Incoming" },
  { href: "/settings", label: "Settings" },
];

/** Shell for every signed-in page. Routes are also gated by proxy.ts, and every query by Convex. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated } = useStoreUser();

  return (
    <div className="flex min-h-full flex-col">
      <Header ready={!isLoading && isAuthenticated} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : isAuthenticated ? (
          children
        ) : (
          <div className="flex flex-col items-center gap-4 py-20 text-center">
            <p className="text-muted-foreground">Please sign in to continue.</p>
            <SignInButton mode="modal">
              <Button>Sign in to lend or borrow</Button>
            </SignInButton>
          </div>
        )}
      </main>
    </div>
  );
}

function Header({ ready }: { ready: boolean }) {
  const pathname = usePathname();
  const me = useQuery(api.users.me, ready ? {} : "skip");
  const nav = me?.role === "admin" ? [...NAV, { href: "/admin", label: "Admin" }] : NAV;

  return (
    <header className="border-b">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link href="/" className="font-semibold tracking-tight">
          LendLoop
        </Link>
        {/* On phones the links get their own row below the logo. */}
        <nav className="order-last flex w-full gap-1 overflow-x-auto text-sm sm:order-none sm:w-auto sm:flex-1">
          {nav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "rounded-md px-2.5 py-1.5 whitespace-nowrap transition-colors hover:bg-muted",
                pathname.startsWith(item.href) ? "bg-muted font-medium" : "text-muted-foreground",
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <UserButton />
        </div>
      </div>
    </header>
  );
}
