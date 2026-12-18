import { NextResponse } from "next/server";
import { changeCustomerPassword, getCurrentCustomer } from "@/lib/customer-auth";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store" };

/**
 * POST /api/account/profile/password { currentPassword, newPassword }
 * Current password is verified server-side before the change.
 */
export async function POST(req: Request) {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer)
    return NextResponse.json({ error: "Please log in first." }, { status: 401, headers });
  const blocked = enforceRateLimits([
    { key: `profile-password:${customer.id}`, rule: { limit: 8, windowMs: 15 * 60_000 } },
    { key: `profile-password-ip:${clientIp(req)}`, rule: { limit: 16, windowMs: 15 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked, "Too many attempts. Please wait a few minutes and try again.");

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object")
    return NextResponse.json({ error: "Invalid request." }, { status: 400, headers });
  const result = await changeCustomerPassword(body);
  if (!result.ok)
    return NextResponse.json({ error: result.error }, { status: result.status, headers });
  return NextResponse.json({ ok: true }, { headers });
}
