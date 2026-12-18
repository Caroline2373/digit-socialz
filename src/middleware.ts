import { NextResponse, type NextRequest } from "next/server";
import { demoModeBlocked, DEMO_BLOCKED_MSG } from "@/lib/demo-guard";

/**
 * Middleware duties:
 * 1. The control dashboard lives at a private path. The old /admin
 *    route is retired and must answer a real 404 (the stub page
 *    alone streams the not-found UI with a 200 status).
 * 2. Demo/mock fail-closed (Phase 2): in production, unless
 *    ALLOW_DEMO_MODE=true was set deliberately, a missing provider
 *    config must NEVER silently fall back to demo behaviour (fake
 *    stock/accounts, auto-approved payments, mock VTU/Telegram).
 *    Instead: 503. /api/health stays reachable so the exact
 *    missing piece is diagnosable in one request.
 */
const PAYMENT_PATHS = new Set([
  "/api/paystack/initialize",
  "/api/paystack/verify",
  "/api/wallet/deposit",
  "/api/wallet/verify",
]);

const envSet = (v: string | undefined) => Boolean((v ?? "").trim());

function unavailable(req: NextRequest, message: string) {
  if (req.nextUrl.pathname.startsWith("/api/"))
    return NextResponse.json(
      { error: message },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  return new NextResponse(
    "Digit Socialz is temporarily unavailable. Please try again shortly.",
    {
      status: 503,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
    },
  );
}

export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (pathname === "/admin" || pathname.startsWith("/admin/"))
    return new NextResponse("Not Found", { status: 404 });

  if (demoModeBlocked() && pathname !== "/api/health") {
    // No Supabase = the whole store would be the in-memory demo
    // (seed catalogue, fake stock, demo accounts). Fail closed.
    if (!envSet(process.env.SUPABASE_URL) || !envSet(process.env.SUPABASE_SERVICE_ROLE_KEY))
      return unavailable(req, DEMO_BLOCKED_MSG);
    // Mock provider flags left on in production: purchases and
    // agent notifications must not be simulated.
    if (
      (pathname.startsWith("/api/vtu") &&
        (process.env.CLUBKONNECT_MOCK ?? "").trim() === "true") ||
      (pathname.startsWith("/api/telegram") &&
        (process.env.TELEGRAM_MOCK ?? "").trim() === "true")
    )
      return unavailable(req, DEMO_BLOCKED_MSG);
    // No Paystack secret = demo auto-approve would deliver for
    // free. Payment endpoints fail closed (wallet-only checkout
    // and browsing are unaffected).
    if (PAYMENT_PATHS.has(pathname) && !envSet(process.env.PAYSTACK_SECRET_KEY))
      return unavailable(
        req,
        "Payments are not configured yet — checkout is not open. Please try again later or contact support on WhatsApp.",
      );
  }
  return NextResponse.next();
}

export const config = {
  // Everything except hashed static assets / image optimizer /
  // favicon, which need no guard and must stay cacheable.
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
