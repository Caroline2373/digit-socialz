import { cleanEnv } from "./supabase";

/**
 * CLOUDFLARE TURNSTILE — server-only verification.
 * -------------------------------------------------
 * The browser widget (see AuthForm) produces a single-use token;
 * this module verifies it against Cloudflare before signup creates
 * an account. The secret key must never reach the browser: only
 * NEXT_PUBLIC_TURNSTILE_SITE_KEY is public.
 *
 * Env vars (both required, see turnstileConfigured):
 *  - NEXT_PUBLIC_TURNSTILE_SITE_KEY — public site key. In Next.js
 *    this is inlined into the browser bundle at BUILD time, so on
 *    Cloudflare/Netlify it must be set as a build variable AND as a
 *    runtime variable (the runtime copy is what this server check
 *    reads). Setting only one of the two places is the classic
 *    rollout trap: widget missing, or server reporting unconfigured.
 *  - TURNSTILE_SECRET_KEY — server-only secret (runtime variable).
 *
 * Also configure the widget's hostname allowlist in the Cloudflare
 * dashboard to the real site hostname(s) only — that is the primary
 * control stopping tokens being minted on other sites; the hostname
 * check below is defence in depth.
 *
 * Verification fails CLOSED: missing secret, missing/oversized
 * token, network error, timeout, non-200, or success:false all
 * return { ok: false }.
 */

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const VERIFY_TIMEOUT_MS = 5_000;
/** Turnstile tokens are ~1–2k chars; anything bigger is not a token. */
const MAX_TOKEN_LENGTH = 4_096;

export const turnstileSiteKey = (): string =>
  cleanEnv(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
const turnstileSecretKey = (): string => cleanEnv(process.env.TURNSTILE_SECRET_KEY);

/** True only when BOTH the public site key and the secret are set. */
export const turnstileConfigured = (): boolean =>
  Boolean(turnstileSiteKey() && turnstileSecretKey());

export type TurnstileResult =
  | { ok: true }
  | {
      ok: false;
      reason: "not_configured" | "missing_token" | "invalid" | "unavailable";
      /** Cloudflare error-codes, for server logs only — never show raw. */
      errorCodes?: string[];
    };

export interface VerifyTurnstileOptions {
  /**
   * Expected widget `action` (we render with action:"signup").
   * Checked only when Cloudflare returns an action — it always does
   * for tokens minted with one, so a missing action means the token
   * was not minted by our widget and is rejected when this is set.
   */
  expectedAction?: string;
  /**
   * Hostnames a token may legitimately have been minted on (site
   * URL host + the host this request arrived on, so a domain move
   * does not lock everyone out). Checked only when non-empty and
   * Cloudflare returns a hostname.
   */
  expectedHostnames?: string[];
}

/**
 * Verify a Turnstile token. `ip` is the caller's IP when known
 * (sent as remoteip; Cloudflare treats it as optional signal).
 */
export async function verifyTurnstile(
  token: unknown,
  ip?: string | null,
  opts: VerifyTurnstileOptions = {}
): Promise<TurnstileResult> {
  const secret = turnstileSecretKey();
  if (!secret) return { ok: false, reason: "not_configured" };
  if (typeof token !== "string" || !token.trim())
    return { ok: false, reason: "missing_token" };
  if (token.length > MAX_TOKEN_LENGTH) return { ok: false, reason: "invalid" };

  const body = new URLSearchParams({ secret, response: token.trim() });
  if (ip) body.set("remoteip", ip);
  // Lets Cloudflare dedupe a retried verification of the same token
  // instead of reporting timeout-or-duplicate.
  try {
    body.set("idempotency_key", crypto.randomUUID());
  } catch { /* older runtime: verification still works without it */ }

  let json: any;
  try {
    const res = await fetch(SITEVERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      cache: "no-store",
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
    });
    if (res.status !== 200) {
      console.error(`[turnstile] siteverify HTTP ${res.status}`);
      return { ok: false, reason: "unavailable" };
    }
    json = await res.json().catch(() => null);
  } catch (e) {
    console.error("[turnstile] siteverify request failed:", e instanceof Error ? e.message : e);
    return { ok: false, reason: "unavailable" };
  }

  if (!json || json.success !== true) {
    const errorCodes = Array.isArray(json?.["error-codes"])
      ? json["error-codes"].filter((c: unknown) => typeof c === "string")
      : undefined;
    // invalid-input-secret etc. mean OUR config is wrong, not the
    // customer — log loudly, still fail closed.
    if (errorCodes?.some((c: string) => c.includes("secret")))
      console.error(`[turnstile] siteverify config error: ${errorCodes.join(", ")}`);
    return { ok: false, reason: "invalid", errorCodes };
  }

  if (opts.expectedAction && json.action !== opts.expectedAction) {
    console.error(`[turnstile] action mismatch: got ${String(json.action)}`);
    return { ok: false, reason: "invalid", errorCodes: ["action-mismatch"] };
  }
  const expectedHosts = (opts.expectedHostnames ?? [])
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  if (expectedHosts.length > 0 && typeof json.hostname === "string" && json.hostname) {
    if (!expectedHosts.includes(json.hostname.trim().toLowerCase())) {
      console.error(`[turnstile] hostname mismatch: got ${json.hostname}`);
      return { ok: false, reason: "invalid", errorCodes: ["hostname-mismatch"] };
    }
  }

  return { ok: true };
}
