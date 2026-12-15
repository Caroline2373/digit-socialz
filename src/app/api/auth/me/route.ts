import { NextResponse } from "next/server";
import { getCurrentCustomer, isDemoAuth } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/auth/me -> { user: { email, name? } | null, demo: boolean }
 * Validates the access token against Supabase Auth; if it has expired
 * but a refresh cookie exists, rotates the session cookies here (route
 * handlers may set cookies, server components may not).
 */
export async function GET() {
  const user = await getCurrentCustomer({ allowRefresh: true });
  return NextResponse.json({ user, demo: isDemoAuth() });
}
