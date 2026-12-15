import { NextResponse } from "next/server";
import { adminCookieValue, checkPassword, isAdminConfigured } from "@/lib/admin-auth";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

// One shared admin password: brute-force brake (per-isolate).
const IP_RULE = { limit: 10, windowMs: 15 * 60_000 }; // 10 / IP / 15 min

export async function POST(req: Request) {
  const blocked = enforceRateLimits([
    { key: `admin-login:ip:${clientIp(req)}`, rule: IP_RULE },
  ]);
  if (blocked)
    return rateLimitedResponse(
      blocked,
      "Too many login attempts. Please wait a few minutes and try again."
    );
  if (!isAdminConfigured())
    return NextResponse.json(
      { error: "Admin password not configured. Set ADMIN_PASSWORD in Netlify environment variables and redeploy." },
      { status: 503 }
    );
  const { password } = await req.json().catch(() => ({}));
  if (!checkPassword(password || ""))
    return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  // Secure cookie on HTTPS (Netlify), but still allow local http testing.
  const proto = req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "");
  res.cookies.set("admin_session", await adminCookieValue(), {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7,
    secure: proto === "https",
  });
  return res;
}
