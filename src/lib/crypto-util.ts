/**
 * Web Crypto helpers — runtime-portable (Node 18+, Netlify, Cloudflare
 * Workers). Replaces node:crypto so the same code runs everywhere.
 * Behaviour/security unchanged: HMAC digests are byte-identical to
 * node:crypto createHmac; comparisons are constant-time.
 */

const enc = new TextEncoder();

export const toHex = (buf: ArrayBuffer | Uint8Array): string =>
  [...new Uint8Array(buf as ArrayBuffer)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

export function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

/** SHA-256 hex digest (idempotency-reference derivation). */
export async function sha256Hex(message: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(message));
  return toHex(digest);
}

export async function hmacHex(
  algorithm: "SHA-256" | "SHA-512",
  key: string,
  message: string
): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    enc.encode(key),
    { name: "HMAC", hash: algorithm },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, enc.encode(message));
  return toHex(sig);
}

/** Constant-time string comparison (lengths are not secret here). */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

/**
 * PBKDF2-HMAC-SHA256 password hash (demo-mode accounts only;
 * production auth is Supabase). Web Crypto has no scrypt, and
 * PBKDF2 is the portable equivalent available on Workers.
 */
export async function pbkdf2Hex(
  password: string,
  salt: string,
  iterations = 100_000,
  keyBytes = 64
): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations },
    keyMaterial,
    keyBytes * 8
  );
  return toHex(bits);
}
