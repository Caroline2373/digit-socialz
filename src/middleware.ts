import { NextResponse, type NextRequest } from "next/server";
import { demoModeBlocked, DEMO_BLOCKED_MSG } from "@/lib/demo-guard";
import { hmacHex, timingSafeEqualStr } from "@/lib/crypto-util";
import { DEFAULT_SECTIONS, type SectionKey, type SectionVisibility } from "@/lib/sections-shared";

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


/* Admin section visibility: hidden sections are completely
   hidden — direct URLs redirect home silently, no 404 page.
   Admin session bypasses for preview. APIs stay blocked. */
const SECTION_PATHS: [string, SectionKey][] = [
  ["/shop", "products"], ["/product", "products"], ["/cart", "products"], ["/checkout", "products"],
  ["/services", "vtu"], ["/boost", "boost"],
  ["/sell", "seller"], ["/account/store", "seller"], ["/storefront", "seller"], ["/storefront-domain", "seller"],
  ["/contact", "support"], ["/account/support", "support"], ["/support/ticket", "support"],
];
let sectionsCache: { value: SectionVisibility; at: number } | null = null;
async function middlewareSections(): Promise<SectionVisibility> {
  if (sectionsCache && Date.now() - sectionsCache.at < 5_000) return sectionsCache.value;
  let value = { ...DEFAULT_SECTIONS };
  const url = (process.env.SUPABASE_URL ?? "").trim().replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (url && key) {
    try {
      const res = await fetch(`${url}/rest/v1/smm_settings?select=value&key=eq.sections&limit=1`, {
        headers: { apikey: key, ...(key.startsWith("sb_") ? {} : { Authorization: `Bearer ${key}` }) },
        signal: AbortSignal.timeout(5_000),
      });
      if (res.ok) {
        const rows = await res.json().catch(() => []);
        const stored = rows?.[0]?.value ?? {};
        for (const k of Object.keys(value) as SectionKey[])
          if (typeof stored[k] === "boolean") value[k] = stored[k];
      }
    } catch { /* fail to launch defaults */ }
  }
  sectionsCache = { value, at: Date.now() };
  return value;
}
async function middlewareIsAdmin(req: NextRequest): Promise<boolean> {
  const password = process.env.ADMIN_PASSWORD?.replace(/[\r\n]+$/, "") ||
    (process.env.NODE_ENV === "production" ? null : "change-me-admin");
  if (!password) return false;
  const value = req.cookies.get("admin_session")?.value ?? "";
  const dot = value.indexOf(".");
  if (dot <= 0) return false;
  const expiryMs = Number(value.slice(0, dot));
  if (!Number.isFinite(expiryMs) || expiryMs < Date.now()) return false;
  const version = process.env.ADMIN_SESSION_VERSION?.trim() || "1";
  const mac = await hmacHex("SHA-256", password,
    version === "1" ? `admin-session-v2:${expiryMs}` : `admin-session-v2:${version}:${expiryMs}`);
  return timingSafeEqualStr(value, `${expiryMs}.${mac}`);
}

const MAIN_HOSTS = new Set(["digitsocialz.com.ng","www.digitsocialz.com.ng","digit-socialz.carolinerobert929.workers.dev","digit-socialz.netlify.app","localhost","127.0.0.1"]);
export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const host = (req.headers.get("host") ?? "").split(":")[0].toLowerCase();
  const sectionHit = SECTION_PATHS.find(([p]) => pathname === p || pathname.startsWith(`${p}/`));
  const sellerSubdomain = !pathname.startsWith("/api/") && host && !MAIN_HOSTS.has(host) && !host.endsWith(".workers.dev") && !host.endsWith(".netlify.app");
  if (sectionHit || sellerSubdomain) {
    const sections = await middlewareSections();
    const key = sectionHit?.[1] ?? "seller";
    if (!sections[key] && !(await middlewareIsAdmin(req))) {
      const url = req.nextUrl.clone();
      if (sellerSubdomain && !sectionHit) { url.protocol = "https:"; url.host = "digitsocialz.com.ng"; url.port = ""; }
      url.pathname = "/"; url.search = "";
      const res = NextResponse.redirect(url, 302);
      res.headers.set("Cache-Control", "no-store");
      return res;
    }
  }
  // Store Builder: name.digitsocialz.com.ng serves ONLY that seller
  // store (rewrite, URL stays on the subdomain — trimming it lands on
  // the seller store home, never the main shop). Premium custom
  // domains route the same way. APIs/assets pass through untouched.
  // SEO: one canonical host. www permanently redirects to the apex
  // (path + query preserved) so Google indexes one copy, not two.
  if (host === "www.digitsocialz.com.ng") {
    const url = req.nextUrl.clone();
    url.protocol = "https:"; url.host = "digitsocialz.com.ng"; url.port = "";
    return NextResponse.redirect(url, 301);
  }
  if (host && !MAIN_HOSTS.has(host) && !host.endsWith(".workers.dev") && !host.endsWith(".netlify.app")
      && !pathname.startsWith("/api/") && !pathname.startsWith("/storefront")) {
    const sub = host.endsWith(".digitsocialz.com.ng")
      ? host.slice(0, -".digitsocialz.com.ng".length) : null;
    const url = req.nextUrl.clone();
    // Tag the rewrite so layout/SiteChrome render NO marketplace
    // chrome (usePathname still sees "/" on the subdomain).
    const tag = () => { const h = new Headers(req.headers); h.set("x-seller-storefront", "1"); return { request: { headers: h } }; };
    if (sub && !sub.includes(".") && sub !== "www") {
      url.pathname = `/storefront/${sub}${pathname === "/" ? "" : pathname}`;
      return NextResponse.rewrite(url, tag());
    }
    if (!sub) {
      url.pathname = `/storefront-domain/${encodeURIComponent(host)}${pathname === "/" ? "" : pathname}`;
      return NextResponse.rewrite(url, tag());
    }
  }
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
