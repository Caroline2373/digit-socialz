import crypto from "crypto";
import { cookies } from "next/headers";

/**
 * Simple admin gate: password from ADMIN_PASSWORD env.
 * - ADMIN_PASSWORD set: that password is required (all environments).
 * - Not set + production: admin login is DISABLED entirely — no
 *   default password works on a public deploy. Set ADMIN_PASSWORD
 *   in Netlify env vars and redeploy to enable /admin.
 * - Not set + local dev: demo default "change-me-admin".
 * Cookie holds an HMAC of a fixed string keyed by the password,
 * so it can't be forged without knowing the password.
 * Production upgrade path: Supabase Auth with an admin role.
 */
// Only a trailing newline from a dashboard paste is stripped — spaces
// inside (or around) a password may be intentional, so leave them be.
const adminPassword = (): string | null =>
  process.env.ADMIN_PASSWORD?.replace(/[\r\n]+$/, "") ||
  (process.env.NODE_ENV === "production" ? null : "change-me-admin");

export const isAdminConfigured = (): boolean => adminPassword() !== null;

// When admin is disabled, key the token with a per-process random
// secret so no cookie value can ever match.
const disabledSecret = crypto.randomBytes(32).toString("hex");
const token = () =>
  crypto
    .createHmac("sha256", adminPassword() ?? disabledSecret)
    .update("admin-session-v1")
    .digest("hex");

export function checkPassword(pw: string): boolean {
  const expected = adminPassword();
  if (!expected) return false; // admin disabled until ADMIN_PASSWORD is set
  const a = Buffer.from(pw), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const adminCookieValue = token;

export async function isAdmin(): Promise<boolean> {
  if (!isAdminConfigured()) return false;
  const c = await cookies();
  return c.get("admin_session")?.value === token();
}
