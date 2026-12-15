import { NextResponse } from "next/server";
import { adminCookieOptions, isAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/admin-audit";

export const dynamic = "force-dynamic";

/** POST /api/admin/logout — clear the admin session cookie. */
export async function POST(req: Request) {
  if (await isAdmin()) await logAdminAudit(req, "admin_logout");
  const res = NextResponse.json({ ok: true });
  res.cookies.set("admin_session", "", { ...adminCookieOptions(req), maxAge: 0 });
  return res;
}
