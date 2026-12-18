import { NextResponse } from "next/server";
import {
  getCurrentCustomer,
  updateCustomerProfile,
} from "@/lib/customer-auth";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store" };

/**
 * PATCH /api/account/profile { name, phone? }
 * Edits the signed-in customer's own profile (name/phone in
 * Supabase user_metadata — no schema change). Email is the account
 * identity and is deliberately not editable here.
 */
export async function PATCH(req: Request) {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer)
    return NextResponse.json({ error: "Please log in first." }, { status: 401, headers });
  const blocked = enforceRateLimits([
    { key: `profile-edit:${customer.id}`, rule: { limit: 20, windowMs: 15 * 60_000 } },
    { key: `profile-edit-ip:${clientIp(req)}`, rule: { limit: 40, windowMs: 15 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked, "Too many profile updates. Please wait a few minutes.");

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object")
    return NextResponse.json({ error: "Invalid request." }, { status: 400, headers });
  const result = await updateCustomerProfile(body);
  if (!result.ok)
    return NextResponse.json(
      { error: result.error, field: result.field },
      { status: result.status, headers },
    );
  return NextResponse.json({ ok: true, user: result.user }, { headers });
}
