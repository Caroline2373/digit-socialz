import { NextResponse } from "next/server";
import {
  cleanEnv, isSupabaseConfigured, sbSelect, supabaseDiagnostics, SupabaseError,
} from "@/lib/supabase";
import { turnstileConfigured } from "@/lib/turnstile";
import { isTotpConfigured } from "@/lib/totp";
import { clubkonnectConfigured, vtyieldConfigured } from "@/lib/vtu";
import { supportReady } from "@/lib/support";
import { telegramConfigured } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/**
 * GET /api/health — launch diagnostics. Booleans/shapes only: NEVER
 * returns secret values, keys, passwords or full URLs, so it is safe to
 * open publicly while setting up. Always HTTP 200 (even when Supabase
 * is down) so the JSON itself is the report:
 *
 *  - adminConfigured false  -> ADMIN_PASSWORD missing in Netlify
 *    (or saved for the wrong deploy context/scope) — redeploy after.
 *  - supabaseConfigured false -> SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
 *    missing. urlLooksValid false -> SUPABASE_URL paste is wrong
 *    (want https://<ref>.supabase.co, …/rest/v1 also accepted).
 *    keyFormat "sb_publishable" -> wrong key pasted; need sb_secret_….
 *  - supabaseOk false + supabaseError -> vars present but the live
 *    probe failed: 401/403 = bad/revoked key, 404 / "relation … does
 *    not exist" = supabase/schema.sql not run in this project,
 *    fetch/timeout errors = SUPABASE_URL points at the wrong host.
 *  - paystackConfigured / emailConfigured / siteUrlSet similarly flag
 *    which launch vars are still missing.
 *  - turnstileConfigured false -> NEXT_PUBLIC_TURNSTILE_SITE_KEY and/or
 *    TURNSTILE_SECRET_KEY missing; production sign-up fails closed
 *    (503) until both are set. The site key must be a BUILD variable
 *    too (it is inlined into the widget), not runtime only.
 *  - walletReady false (with supabaseOk true) -> supabase/wallet.sql
 *    has not been run yet; wallet shows "being set up" and Paystack
 *    checkout is unaffected. null = Supabase not configured (demo).
 */

/** Strip anything secret-shaped or URL-like out of an error message. */
function sanitise(msg: string): string {
  return msg
    .replace(/sb_(secret|publishable)_[A-Za-z0-9_-]+/g, "sb_$1_[redacted]")
    .replace(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[jwt redacted]")
    .replace(/https?:\/\/[^\s"']+/g, "[url redacted]")
    .replace(/\b(sk|pk)_(test|live)_[A-Za-z0-9]+/g, "$1_$2_[redacted]")
    .slice(0, 300);
}

export async function GET() {
  const supabaseConfigured = isSupabaseConfigured();
  let supabaseOk: boolean | null = null; // null = not configured
  let supabaseError: { status?: number; code?: string; message: string } | undefined;

  if (supabaseConfigured) {
    try {
      // Lightweight live probe; also proves schema.sql ran (store_meta).
      await sbSelect("store_meta", { select: "key", limit: "1" });
      supabaseOk = true;
    } catch (e) {
      supabaseOk = false;
      if (e instanceof SupabaseError) {
        supabaseError = { status: e.status, ...(e.code ? { code: e.code } : {}), message: sanitise(e.message) };
      } else {
        const cause = (e as { cause?: { code?: unknown } })?.cause;
        supabaseError = {
          ...(typeof cause?.code === "string" ? { code: cause.code } : {}),
          message: sanitise(e instanceof Error ? `${e.name}: ${e.message}` : String(e)),
        };
      }
    }
  }

  // Wallet probe: proves supabase/wallet.sql ran. A setup error means
  // "migration pending" (walletReady false), anything else is a real
  // Supabase problem already reported via supabaseOk above.
  let walletReady: boolean | null = null;
  if (supabaseConfigured && supabaseOk) {
    try {
      await sbSelect("wallets", { select: "user_id", limit: "1" });
      walletReady = true;
    } catch {
      walletReady = false;
    }
  }

  let vtuReady: boolean | null = null;
  if (supabaseConfigured && supabaseOk) {
    try { await sbSelect("vtu_plans", { select: "id", limit: "1" }); vtuReady = true; }
    catch { vtuReady = false; }
  }
  // Support probe: proves supabase/support.sql ran (agents/tickets).
  const supportReadyValue =
    supabaseConfigured && supabaseOk ? await supportReady() : null;
  const emailProvider = cleanEnv(process.env.BREVO_API_KEY)
    ? "brevo"
    : cleanEnv(process.env.RESEND_API_KEY)
      ? "resend"
      : "none";

  // Brevo live probe: validate API key + check EMAIL_FROM is a verified,
  // active sender (the two usual reasons delivery mail silently fails).
  let emailOk: boolean | null = null;
  let emailError: { status?: number; message: string } | undefined;
  let emailSenderVerified: boolean | undefined;
  if (emailProvider === "brevo") {
    const apiKey = cleanEnv(process.env.BREVO_API_KEY)!;
    const fromRaw = cleanEnv(process.env.EMAIL_FROM) || "";
    const fromEmail = (fromRaw.match(/<([^<>]+)>/)?.[1] || fromRaw).trim().toLowerCase();
    try {
      const res = await fetch("https://api.brevo.com/v3/senders", {
        headers: { "api-key": apiKey, Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) {
        emailOk = false;
        emailError = { status: res.status, message: sanitise(await res.text()) };
      } else {
        const data = (await res.json()) as {
          senders?: { email?: string; active?: boolean }[];
        };
        const match = (data.senders || []).find(
          (s) => (s.email || "").toLowerCase() === fromEmail
        );
        emailSenderVerified = Boolean(match?.active);
        emailOk = emailSenderVerified;
        if (!match) emailError = { message: "EMAIL_FROM is not a Brevo sender" };
        else if (!match.active)
          emailError = { message: "Brevo sender exists but is not verified/active" };
      }
    } catch (e) {
      emailOk = false;
      emailError = {
        message: sanitise(e instanceof Error ? `${e.name}: ${e.message}` : String(e)),
      };
    }
  }

  return NextResponse.json(
    {
      ok: supabaseOk !== false,
      adminConfigured: Boolean(process.env.ADMIN_PASSWORD?.replace(/[\r\n]+$/, "")),
      // Boolean only — the TOTP secret itself is never reported.
      adminTotpConfigured: isTotpConfigured(),
      supabaseConfigured,
      supabase: supabaseDiagnostics(),
      supabaseOk,
      ...(supabaseError ? { supabaseError } : {}),
      paystackConfigured: Boolean(cleanEnv(process.env.PAYSTACK_SECRET_KEY)),
      paystackPublicConfigured: Boolean(cleanEnv(process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY)),
      emailConfigured: emailProvider !== "none",
      emailProvider,
      emailFromSet: Boolean(cleanEnv(process.env.EMAIL_FROM)),
      emailOk,
      ...(emailSenderVerified !== undefined ? { emailSenderVerified } : {}),
      ...(emailError ? { emailError } : {}),
      siteUrlSet: Boolean(cleanEnv(process.env.NEXT_PUBLIC_SITE_URL)),
      turnstileConfigured: turnstileConfigured(),
      walletReady,
      clubkonnectConfigured: clubkonnectConfigured(),
      vtyieldConfigured: vtyieldConfigured(),
      vtuReady,
      supportReady: supportReadyValue,
      // Boolean only — bot token/webhook secret never reported.
      telegramConfigured: telegramConfigured(),
      // Deploy marker: 2 = exact Nellobyte routes (orders/airtime etc),
      // 3 = pending requery, 4 = MTN non-SME preference,
      // 5 = background + auto-poll status resolution,
      // 6 = Vtyield MTN data provider.
      // If absent live, Cloudflare has not deployed that commit yet.
      vtuRouteVersion: 6,
      // 8 = effortless Telegram replies: plain text to latest/
      // active ticket, Reply force-reply button, /reply picker.
      // 7 = Telegram "/" command menu (setMyCommands +
      // descriptions; /tickets /desk /claim /resolve handlers).
      // 6 = fair routing: least-busy + round-robin fairness,
      // online/offline, 15-min escalation reassign, workload report.
      // 5 = Telegram one-secret setup (token only + admin Connect
      // button registers webhook; username/secret derived).
      // 4 = Telegram support bot (one bot, agents self-link).
      // 1 = customer support system (agents SUP-IDs, /ds-support
      // desk, tickets from /contact). supportReady false until
      // supabase/support.sql is run.
      // 10 = readable support history: one entry per purchase
      // (wallet ledger merged in), masked phone/email in free
      // text, spaced short-line Telegram/desk cards, short refs.
      // 9 = close ticket + customer recent transactions.
      supportVersion: 10,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
