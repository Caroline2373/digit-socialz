import { timingSafeEqualStr, toHex } from "./crypto-util";
import { cleanEnv } from "./supabase";

/**
 * Admin TOTP two-factor (RFC 6238: HMAC-SHA1, 6 digits, 30s step)
 * via Web Crypto — same code on Node, Netlify and Cloudflare Workers.
 *
 * Env (server secrets only, never logged, never in health output):
 *  - ADMIN_TOTP_SECRET — base32 secret. When set, admin login
 *    requires password + a valid code (or a recovery code below).
 *    When unset, the dashboard shows a one-time setup panel that
 *    generates a secret for the owner to scan/enter into an
 *    authenticator app and paste into this env var. Clearing the
 *    env var is the reset path if the authenticator is lost.
 *  - ADMIN_TOTP_RECOVERY_HASHES — optional comma-separated SHA-256
 *    hex hashes of one-time recovery codes. A matching code is
 *    accepted instead of a TOTP code; because hashes live in env
 *    (read-only at runtime) "one-time" is enforced best-effort per
 *    isolate, so after using one, remove its hash from the env var.
 */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Uint8Array | null {
  const clean = input.toUpperCase().replace(/[\s=-]+/g, "");
  if (!clean || /[^A-Z2-7]/.test(clean)) return null;
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return out.length >= 10 ? new Uint8Array(out) : null;
}

/** 160-bit secret, base32 — the standard authenticator size. */
export function generateTotpSecret(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return base32Encode(bytes);
}

export const totpSecretFromEnv = (): string =>
  cleanEnv(process.env.ADMIN_TOTP_SECRET).replace(/\s+/g, "").toUpperCase();

export const isTotpConfigured = (): boolean =>
  base32Decode(totpSecretFromEnv()) !== null;

export function otpauthUrl(secret: string, account = "admin"): string {
  const label = encodeURIComponent(`Digit Socialz:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(
    "Digit Socialz"
  )}&algorithm=SHA1&digits=6&period=30`;
}

async function codeForCounter(key: Uint8Array, counter: number): Promise<string> {
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) {
    msg[i] = c % 256;
    c = Math.floor(c / 256);
  }
  const cryptoKey = await crypto.subtle.importKey(
    "raw", key as BufferSource, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]
  );
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, msg as BufferSource));
  const offset = sig[sig.length - 1] & 0x0f;
  const binary =
    ((sig[offset] & 0x7f) << 24) |
    (sig[offset + 1] << 16) |
    (sig[offset + 2] << 8) |
    sig[offset + 3];
  return String(binary % 1_000_000).padStart(6, "0");
}

/**
 * Replay guard (best effort, per isolate): a code that already
 * logged in cannot be reused inside its validity window. Entries
 * expire after 2 minutes. Cross-isolate replay remains possible
 * for <90s; rate limiting + password requirement bound the risk.
 */
const g = globalThis as unknown as { __totpUsed?: Map<string, number> };
const usedCodes: Map<string, number> = (g.__totpUsed ??= new Map());

/**
 * Verify a 6-digit code against `secret` with a ±1 step window
 * (clock drift). Constant-time comparison per candidate.
 * `consume` marks the code used (login); setup test passes false.
 */
export async function verifyTotpCode(
  secret: string,
  code: string,
  consume = true
): Promise<boolean> {
  const key = base32Decode(secret);
  const clean = String(code || "").replace(/\s+/g, "");
  if (!key || !/^\d{6}$/.test(clean)) return false;
  const counter = Math.floor(Date.now() / 30_000);
  let matched = false;
  for (const delta of [-1, 0, 1]) {
    const expected = await codeForCounter(key, counter + delta);
    if (timingSafeEqualStr(clean, expected)) matched = true;
  }
  if (!matched) return false;
  const now = Date.now();
  for (const [k, exp] of usedCodes) if (exp < now) usedCodes.delete(k);
  const replayKey = `${counter}:${clean}`;
  if (consume) {
    if (usedCodes.has(replayKey)) return false;
    usedCodes.set(replayKey, now + 120_000);
  }
  return true;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(text)
  );
  return toHex(digest);
}

/** Recovery-code check against ADMIN_TOTP_RECOVERY_HASHES. */
export async function verifyRecoveryCode(code: string): Promise<boolean> {
  const hashes = cleanEnv(process.env.ADMIN_TOTP_RECOVERY_HASHES)
    .split(",").map((h) => h.trim().toLowerCase()).filter(Boolean);
  const clean = String(code || "").trim().toLowerCase().replace(/\s+/g, "");
  if (!hashes.length || clean.length < 8) return false;
  const hash = await sha256Hex(clean);
  let matched = false;
  for (const h of hashes) if (timingSafeEqualStr(hash, h)) matched = true;
  if (!matched) return false;
  const now = Date.now();
  for (const [k, exp] of usedCodes) if (exp < now) usedCodes.delete(k);
  const replayKey = `recovery:${hash}`;
  if (usedCodes.has(replayKey)) return false;
  // Best-effort one-time per isolate; owner removes the hash after use.
  usedCodes.set(replayKey, now + 24 * 60 * 60_000);
  return true;
}
