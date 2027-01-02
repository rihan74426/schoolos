import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

const isPublic = createRouteMatcher([
  "/",
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/join(.*)",
  "/privacy", // public trust pages (draft wording, see lib/legal-copy.ts)
  "/terms",
  "/data-protection",
  "/pilot",
  "/roles", // public "who can do what" page, built from the permission matrix
  "/apply(.*)", // public admission form: signed token, honeypot and rate limits inside the service
  "/offline", // shown by the service worker when there is no connection
  "/pwa-icon(.*)",
  "/api/health",
  "/api/webhooks(.*)",
  "/api/cron(.*)", // protected by CRON_SECRET in the route
]);

export default clerkMiddleware(async (auth, req) => {
  if (!isPublic(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: ["/((?!_next|.*\\..*).*)", "/(api|trpc)(.*)"],
};
