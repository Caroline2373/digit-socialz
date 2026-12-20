import { hmacHex, randomHex, timingSafeEqualStr } from "./crypto-util";
import { cookies } from "next/headers";

/**
 * Admin gate for /ds-control: password from ADMIN_PASSWORD env,
 * plus TOTP two-factor when ADMIN_TOTP_SECRET is set (see totp.ts).
 * - ADMIN_PASSWORD set: that password is required (all environments).
 * - Not set + production: admin login is DISABLED entirely — no
 *   default password works on a public deploy.
 * - Not set + local dev: demo default "change-me-admin".
 * Session cookie: "<expiryMs>.<HMAC>" keyed by the password, so it
 * can't be forged without the password and dies on its own after
 * at most 12 hours even if copied. httpOnly + SameSite=Strict;
 * Secure everywhere except plain-http localhost development.
 */
const adminPassword = (): string | null =>
  process.env.ADMIN_PASSWORD?.replace(/[\r\n]+$/, "") ||
  (process.env.NODE_ENV === "production" ? null : "change-me-admin");

export const isAdminConfigured = (): boolean => adminPassword() !== null;

export const ADMIN_SESSION_MAX_AGE = 60 * 60 * 12; // 12 hours

// When admin is disabled, key the token with a per-process random
// secret so no cookie value can ever match.
const disabledSecret = randomHex(32);

async function sign(expiryMs: number): Promise<string> {
  // ADMIN_SESSION_VERSION (Batch 1): bump it in Cloudflare to
  // revoke every existing admin session immediately, without
  // changing the password. Unset = "1" (existing sessions keep
  // working until expiry or the first bump).
  const version = process.env.ADMIN_SESSION_VERSION?.trim() || "1";
  const mac = await hmacHex(
    "SHA-256",
    adminPassword() ?? disabledSecret,
    version === "1" ? `admin-session-v2:${expiryMs}` : `admin-session-v2:${version}:${expiryMs}`
  );
  return `${expiryMs}.${mac}`;
}

export function checkPassword(pw: string): boolean {
  const expected = adminPassword();
  if (!expected) return false; // admin disabled until ADMIN_PASSWORD is set
  return timingSafeEqualStr(pw, expected);
}

/** Fresh session cookie value, expiring in <= 12h. */
export const adminCookieValue = (): Promise<string> =>
  sign(Date.now() + ADMIN_SESSION_MAX_AGE * 1000);

export async function isAdmin(): Promise<boolean> {
  if (!isAdminConfigured()) return false;
  const c = await cookies();
  const value = c.get("admin_session")?.value ?? "";
  const dot = value.indexOf(".");
  if (dot <= 0) return false;
  const expiryMs = Number(value.slice(0, dot));
  if (!Number.isFinite(expiryMs) || expiryMs < Date.now()) return false;
  // Reject absurd lifetimes (forged far-future expiry can't pass the
  // HMAC anyway, but keep the invariant explicit).
  if (expiryMs > Date.now() + (ADMIN_SESSION_MAX_AGE + 60) * 1000) return false;
  return timingSafeEqualStr(value, await sign(expiryMs));
}

/** Cookie attributes for set/clear — one place so they always match. */
export function adminCookieOptions(req: Request) {
  const url = new URL(req.url);
  const proto =
    req.headers.get("x-forwarded-proto") || url.protocol.replace(":", "");
  const isLocalhost = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    path: "/",
    maxAge: ADMIN_SESSION_MAX_AGE,
    // Secure on the real site (https, and any non-localhost host);
    // plain-http localhost dev would silently drop a Secure cookie.
    secure: proto === "https" || !isLocalhost,
  };
}
