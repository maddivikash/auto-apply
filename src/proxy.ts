import { NextResponse } from "next/server";
import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Connector surfaces do their own auth (OAuth tokens, API keys) inside the handlers.
const isPublic = createRouteMatcher(["/", "/sign-in(.*)", "/sign-up(.*)", "/invite(.*)", "/api/visit", "/api/stripe", "/api/runner(.*)", "/api/internal(.*)", "/api/applications/(.*)/(pdf|screenshot)", "/api/v1(.*)", "/mcp(.*)", "/.well-known(.*)", "/openapi.json", "/connect/docs", "/privacy", "/terms", "/sprint(.*)"]);

// Local design previews only: never set on Vercel.
const preview = process.env.NODE_ENV !== "production" && !!process.env.DEV_FAKE_USER;

// Old production hostnames send people to lazyapply.online. Machine endpoints stay put: a runner, MCP client or
// API caller still configured with the old URL would lose its Authorization header on a cross-host redirect.
const CANONICAL = "lazyapply.online";
const OLD_HOSTS = new Set(["www.lazyapply.online", "auto-apply-app.vercel.app", "auto-apply-lemon.vercel.app"]);
const isMachine = createRouteMatcher(["/api(.*)", "/mcp(.*)", "/.well-known(.*)", "/openapi.json"]);

export default preview ? () => NextResponse.next() : clerkMiddleware(async (auth, req) => {
  // Retired personal aliases must not redirect people to the public site.
  // Vercel cron calls the deployment hostname. The route also validates this secret.
  if (req.nextUrl.pathname === "/api/internal/reminders" && process.env.CRON_SECRET &&
      req.headers.get("authorization") === "Bearer " + process.env.CRON_SECRET) return NextResponse.next();
  if (req.nextUrl.hostname.endsWith(".vercel.app") && /vikash|maddi/i.test(req.nextUrl.hostname)) {
    return new NextResponse(null, { status: 410, headers: { "X-Robots-Tag": "noindex" } });
  }
  if (OLD_HOSTS.has(req.nextUrl.hostname) && !isMachine(req) && (req.method === "GET" || req.method === "HEAD")) {
    const to = new URL(req.nextUrl.pathname + req.nextUrl.search, `https://${CANONICAL}`);
    return NextResponse.redirect(to, 308);
  }
  if (preview) return;
  if (!isPublic(req)) await auth.protect();
  // Sign-in preserves the query string. Restore the requested section after authentication.
  const focus = req.nextUrl.searchParams.get("focus");
  if (req.method === "GET" && /^\/a\/[\w-]+$/.test(req.nextUrl.pathname) && (focus === "answers" || focus === "top-code")) {
    const target = new URL(req.url);
    target.searchParams.delete("focus");
    target.hash = focus;
    return NextResponse.redirect(target);
  }
}, { signInUrl: "/sign-in", signUpUrl: "/sign-up" });

export const config = {
  matcher: [
    { source: "/:path*", has: [{ type: "host", value: ".*(?:vikash|maddi).*\\.vercel\\.app" }] },
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|tgz|webmanifest|webm|mp4)).*)", "/(api|trpc)(.*)"]
};
