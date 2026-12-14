import { NextResponse } from "next/server";
import { adminCookieValue, checkPassword } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const { password } = await req.json().catch(() => ({}));
  if (!checkPassword(password || ""))
    return NextResponse.json({ error: "Wrong password" }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  // Secure cookie on HTTPS (Vercel), but still allow local http testing.
  const proto = req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "");
  res.cookies.set("admin_session", adminCookieValue(), {
    httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 7,
    secure: proto === "https",
  });
  return res;
}
