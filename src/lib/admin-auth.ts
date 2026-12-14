import crypto from "crypto";
import { cookies } from "next/headers";

/**
 * Simple admin gate: password from ADMIN_PASSWORD env
 * (demo default "change-me-admin" — MUST change before launch).
 * Cookie holds an HMAC of a fixed string keyed by the password,
 * so it can't be forged without knowing the password.
 * Production upgrade path: Supabase Auth with an admin role.
 */
const adminPassword = () => process.env.ADMIN_PASSWORD || "change-me-admin";
const token = () =>
  crypto.createHmac("sha256", adminPassword()).update("admin-session-v1").digest("hex");

export function checkPassword(pw: string): boolean {
  const a = Buffer.from(pw), b = Buffer.from(adminPassword());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const adminCookieValue = token;

export async function isAdmin(): Promise<boolean> {
  const c = await cookies();
  return c.get("admin_session")?.value === token();
}
