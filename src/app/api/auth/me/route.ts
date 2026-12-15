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
  try {
    const user = await getCurrentCustomer({ allowRefresh: true });
    return NextResponse.json(
      { user, demo: isDemoAuth() },
      { headers: { "Cache-Control": "private, no-store" } }
    );
  } catch (e) {
    console.error("[auth] me failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { user: null, demo: isDemoAuth(), error: "Could not check your session." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } }
    );
  }
}
