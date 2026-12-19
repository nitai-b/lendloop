import { clerkMiddleware } from "@clerk/nextjs/server";

// Deny by default: everything except the landing page requires a signed-in user.
// This is a UX gate only. Authorization is enforced again in every Convex
// function, which is the real security boundary.
export default clerkMiddleware(async (auth, req) => {
  if (req.nextUrl.pathname !== "/") await auth.protect();
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};
