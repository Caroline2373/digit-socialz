import { NextResponse } from "next/server";
import {
  isDemoAuth,
  isValidEmail,
  normalizeEmail,
  signupCustomer,
  type AuthField,
} from "@/lib/customer-auth";
import { checkRateLimit, recordRateLimit } from "@/lib/rate-limit";
import { turnstileConfigured, verifyTurnstile } from "@/lib/turnstile";
import { cleanEnv } from "@/lib/supabase";
import { pinStrengthError, setTransactionPin, PinError } from "@/lib/transaction-pin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * POST /api/auth/signup { name, email, phone, password, turnstileToken }
 * -> { ok: true, user: { id, email, name?, phone? }, demo }
 *    Account created already email-confirmed (Admin API) and session
 *    cookies set — the customer is logged in immediately. There is
 *    no confirmation-email step anymore.
 * -> { error, field? } with 400 (validation / captcha), 409 (email
 *    already registered), 429 (rate limited, + Retry-After),
 *    502 (account service), 503 (Turnstile not configured in prod).
 *
 * Order of defences matters:
 *  1. Rate-limit CHECK (peek only) — a blocked caller must not burn
 *     their single-use Turnstile token finding out.
 *  2. Turnstile verify — production fails CLOSED (503) when the
 *     keys are not configured yet, so signup can never run
 *     unprotected by accident; add the keys before deploying.
 *     Demo mode bypasses only when keys are absent; if keys are
 *     configured they are verified even in demo, so the widget flow
 *     can be tested locally end to end.
 *  3. Record the attempt, then create the account. Recording after
 *     the captcha means failed captchas don't consume quota, but
 *     every genuine create attempt (including "already exists")
 *     does.
 */

// Per-isolate limits (see rate-limit.ts for the honest caveats).
// IP limit is deliberately not tighter: mobile networks
// put many customers behind shared CGNAT addresses, and Turnstile
// is the primary bot defence — this only stops single-source floods.
const IP_RULE = { limit: 10, windowMs: 15 * 60_000 }; // 10 / IP / 15 min
const EMAIL_RULE = { limit: 3, windowMs: 60 * 60_000 }; // 3 / email / hour

const MAX_BODY_BYTES = 16_384;

/**
 * Caller IP from platform headers. cf-connecting-ip is set by
 * Cloudflare and cannot be spoofed through it; x-forwarded-for's
 * first hop is what Netlify/most proxies provide. Only used for
 * rate limiting and as a Turnstile signal, never for authorization.
 */
function clientIp(req: Request): string | null {
  const candidates = [
    req.headers.get("cf-connecting-ip"),
    req.headers.get("x-forwarded-for")?.split(",")[0],
    req.headers.get("x-real-ip"),
  ];
  for (const c of candidates) {
    const ip = c?.trim();
    // Loose shape check (IPv4/IPv6 chars only, bounded length) so a
    // junk header cannot become an unbounded rate-limit key.
    if (ip && ip.length <= 45 && /^[0-9a-fA-F:.]+$/.test(ip)) return ip;
  }
  return null;
}

/** Hostnames a Turnstile token may have been minted on. */
function expectedHostnames(req: Request): string[] {
  const hosts = new Set<string>();
  const site = cleanEnv(process.env.NEXT_PUBLIC_SITE_URL);
  if (site) {
    try {
      hosts.add(new URL(site).hostname.toLowerCase());
    } catch { /* malformed site URL: health endpoint reports it */ }
  }
  // The host this request actually arrived on (platform-set). This
  // keeps signup working across a domain move (workers.dev →
  // custom domain) before NEXT_PUBLIC_SITE_URL catches up, while
  // still rejecting tokens minted on unrelated sites.
  const host = req.headers.get("host")?.split(":")[0]?.trim().toLowerCase();
  if (host) hosts.add(host);
  return [...hosts];
}

function fail(error: string, status: number, field: AuthField, retryAfterSeconds?: number) {
  return NextResponse.json(
    { error, field, ...(retryAfterSeconds ? { retryAfterSeconds } : {}) },
    {
      status,
      ...(retryAfterSeconds
        ? { headers: { "Retry-After": String(retryAfterSeconds) } }
        : {}),
    }
  );
}

export async function POST(req: Request) {
  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES)
    return fail("That request was too large. Please try again.", 413, "form");

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body))
    return fail("Please check your details and try again.", 400, "form");

  const email = normalizeEmail((body as any).email);
  const ip = clientIp(req);
  const ipKey = `signup:ip:${ip ?? "unknown"}`;
  const emailKey = isValidEmail(email) ? `signup:email:${email}` : null;

  // 1) Rate-limit check (peek — records nothing yet).
  const ipCheck = checkRateLimit(ipKey, IP_RULE);
  if (!ipCheck.allowed)
    return fail(
      "Too many sign-up attempts from this connection. Please wait a few minutes and try again.",
      429, "form", ipCheck.retryAfterSeconds
    );
  if (emailKey) {
    const emailCheck = checkRateLimit(emailKey, EMAIL_RULE);
    if (!emailCheck.allowed)
      return fail(
        "Too many sign-up attempts for this email. Please wait a while and try again, or log in if you already have an account.",
        429, "email", emailCheck.retryAfterSeconds
      );
  }

  // 2) Turnstile (fail closed in production when unconfigured).
  if (turnstileConfigured()) {
    const token = (body as any).turnstileToken ?? (body as any)["cf-turnstile-response"];
    const verdict = await verifyTurnstile(token, ip, {
      expectedAction: "signup",
      expectedHostnames: expectedHostnames(req),
    });
    if (!verdict.ok) {
      if (verdict.reason === "unavailable")
        return fail(
          "We could not verify that you are human just now. Please check your connection and try again.",
          502, "turnstile"
        );
      return fail(
        verdict.reason === "missing_token"
          ? "Please complete the verification check below, then try again."
          : "Verification failed or expired. Please complete the check again and retry.",
        400, "turnstile"
      );
    }
  } else if (!isDemoAuth()) {
    console.error(
      "[signup] Turnstile is not configured (NEXT_PUBLIC_TURNSTILE_SITE_KEY / TURNSTILE_SECRET_KEY) — refusing signup in production."
    );
    return fail(
      "Account sign-up is temporarily unavailable. Please try again later or message support on WhatsApp.",
      503, "form"
    );
  }
  // Demo mode with no Turnstile keys: bypass (local development).

  // Transaction PIN is set at account opening: validate before
  // creating the account so a weak PIN never orphans an account.
  const pinErr = pinStrengthError((body as any).pin);
  if (pinErr) return fail(pinErr, 400, "pin" as AuthField);

  // 3) Record the attempt, then create + auto-login.
  recordRateLimit(ipKey, IP_RULE);
  if (emailKey) recordRateLimit(emailKey, EMAIL_RULE);

  const result = await signupCustomer(body as any);
  if (!result.ok)
    return fail(result.error, result.status, result.field ?? "form");
  let pinSet = true;
  try {
    await setTransactionPin(result.user.id, result.user.email, (body as any).pin);
  } catch (e) {
    // Account exists + signed in; PIN prompt at first payment will
    // finish setup (e.g. SQL not run yet). Never fail the signup.
    pinSet = false;
    console.error("[signup] PIN set deferred:", e instanceof PinError ? e.code : e);
  }
  return NextResponse.json({ ok: true, user: result.user, demo: isDemoAuth(), pinSet });
}
