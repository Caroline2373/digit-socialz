import { NextResponse } from "next/server";
import { getCurrentCustomer, safeNextPath } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/auth/refresh?next=/account
 * Bounce target for server components (e.g. /account) when the access
 * cookie has expired but a refresh cookie remains: refresh + rotate
 * cookies here, then redirect back to `next` (internal paths only),
 * or to /login?next=... if the session is gone.
 */
export async function GET(req: Request) {
  const next = safeNextPath(new URL(req.url).searchParams.get("next"));
  const user = await getCurrentCustomer({ allowRefresh: true });
  const target = user ? next : `/login?next=${encodeURIComponent(next)}`;
  return NextResponse.redirect(new URL(target, req.url));
}
