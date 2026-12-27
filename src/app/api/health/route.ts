import { NextResponse } from "next/server";
import {
  cleanEnv, isSupabaseConfigured, sbRpc, sbSelect, supabaseDiagnostics, SupabaseError,
} from "@/lib/supabase";
import { turnstileConfigured } from "@/lib/turnstile";
import { isTotpConfigured } from "@/lib/totp";
import { clubkonnectConfigured, vtuMockMode, vtyieldConfigured } from "@/lib/vtu";
import { supportReady, telegramCustomersProbe } from "@/lib/support";
import { telegramConfigured, telegramMockMode } from "@/lib/telegram";
import { allowDemoMode, demoModeBlocked } from "@/lib/demo-guard";
import { isDemoPayments, paystackExpectedMode, paystackModeMismatch } from "@/lib/payments";
import { expireStalePendingOrders, listProducts } from "@/lib/store";
import { expireStaleSellerOrders, sellerStoresStatus, SELLER_STORE_VERSION } from "@/lib/seller-stores";
import { sellerVaultReady } from "@/lib/seller-vault";
import { sellerEarningsStatus } from "@/lib/seller-stores";
import { ADMIN_BOT_VERSION, adminTelegramConfigured, adminTelegramStatus } from "@/lib/admin-telegram-core";
import { smmStatus, SMM_VERSION, listSmmServices, smmServiceOrderable } from "@/lib/smm";
import { pinReady, PIN_VERSION } from "@/lib/transaction-pin";
import { getSections, DEFAULT_SECTIONS } from "@/lib/sections";
import { smsStatus, SMS_VERSION } from "@/lib/sms-verification";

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
  // Traffic-driven housekeeping (throttled inside): expire stale
  // unpaid checkouts. Never blocks the health reply.
  void expireStalePendingOrders().catch(() => 0);
  void expireStaleSellerOrders().catch(() => 0);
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
  // Remaining probes in parallel (was four sequential round trips):
  // wallet schema, VTU schema, support schema, product counts.
  let walletReady: boolean | null = null;
  let vtuReady: boolean | null = null;
  let supportReadyValue: boolean | null = null;
  // Batch 5 (audit 29): prove the LATEST sql files ran, not just
  // the base tables. supportLatestReady selects the newest
  // support.sql columns/tables (force-logout session_version,
  // routing/escalation, read receipts, Telegram dedupe) — any
  // missing piece makes PostgREST error, so false means re-run
  // supabase/support.sql. adminAuditReady probes admin_audit_log.
  // perfIndexesReady cannot be seen over PostgREST (indexes are
  // not exposed), so it comes from the optional read-only
  // ds_health_probes() RPC (supabase/health-probes.sql): null =
  // that file not run yet (unknown, not false).
  let supportLatestReady: boolean | null = null;
  let adminAuditReady: boolean | null = null;
  let perfIndexesReady: boolean | null = null;
  let productCounts: { total: number; active: number } | null = null;
  if (supabaseConfigured && supabaseOk) {
    const probe = async (table: string, select = "*") => {
      try { await sbSelect(table, { select, limit: "1" }); return true; }
      catch { return false; }
    };
    const probeSupportLatest = async () => {
      const parts = await Promise.all([
        probe("support_agents", "session_version,is_online,telegram_chat_id"),
        probe("support_tickets", "customer_last_read_at,agent_last_read_at,assigned_at,awaiting_agent_since,escalated_at,escalation_notified_at"),
        probe("support_telegram_updates", "update_id"),
        probe("support_telegram_messages", "chat_id"),
      ]);
      return parts.every(Boolean);
    };
    const probePerfIndexes = async (): Promise<boolean | null> => {
      try {
        const r = await sbRpc<{ perf_indexes_ready?: unknown }>("ds_health_probes");
        return typeof r?.perf_indexes_ready === "boolean" ? r.perf_indexes_ready : null;
      } catch { return null; }
    };
    [walletReady, vtuReady, supportReadyValue, supportLatestReady, adminAuditReady, perfIndexesReady, productCounts] =
      await Promise.all([
        probe("wallets"),
        probe("vtu_plans"),
        supportReady(),
        probeSupportLatest(),
        probe("admin_audit_log", "id"),
        probePerfIndexes(),
        listProducts({ includeInactive: true })
          .then((ps) => ({
            total: ps.length,
            active: ps.filter((x) => x.active).length,
          }))
          .catch(() => null),
      ]);
  } else if (!supabaseConfigured) {
    // Demo catalogue counts (local/demo only; production without
    // Supabase fails closed in middleware but health still reports).
    productCounts = await listProducts({ includeInactive: true })
      .then((ps) => ({ total: ps.length, active: ps.filter((x) => x.active).length }))
      .catch(() => null);
  }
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
      // Mode only, never the key: live/test from the secret prefix,
      // demo when auto-approve would run, not_configured when
      // production fail-closed blocks payments.
      // Batch 1 money/security fixes live (seller replay, mode
      // guard, reversals, bot guards, Boost float, placeholder
      // fallback, wallet legal copy, PIN atomicity, seller stock).
      batch1Version: 1,
      // Batch 2 text declutter (audit items 11-17) live.
      batch2Version: 1,
      batch3Version: 1,
      // Batch 4 lag (audit 22-24): shine kept+synced, paused
      // off-screen; faster theme fade; save-data prefetch.
      batch4Version: 1,
      // Batch 5 SEO/ops (audit 25-29): /sell+/track canonicals,
      // fixed sitemap dates, ticket-first email + failure alerts,
      // docs/runbooks, SQL health probes below.
      batch5Version: 1,
      paystackExpectedMode: paystackExpectedMode(),
      paystackModeMismatch: Boolean(paystackModeMismatch()),
      paystackMode: (() => {
        const key = cleanEnv(process.env.PAYSTACK_SECRET_KEY);
        if (key.startsWith("sk_live_")) return "live";
        if (key.startsWith("sk_test_")) return "test";
        if (key) return "configured";
        return isDemoPayments() ? "demo" : "not_configured";
      })(),
      // Demo/mock posture (Phase 2): demoMode = something would
      // simulate right now; allowDemoMode/demoBlocked explain why.
      demoMode:
        !supabaseConfigured || isDemoPayments() || vtuMockMode() || telegramMockMode(),
      allowDemoMode: allowDemoMode(),
      demoBlocked: demoModeBlocked(),
      mock: { vtu: vtuMockMode(), telegram: telegramMockMode() },
      productCounts,
      emailConfigured: emailProvider !== "none",
      emailProvider,
      emailFromSet: Boolean(cleanEnv(process.env.EMAIL_FROM)),
      emailOk,
      ...(emailSenderVerified !== undefined ? { emailSenderVerified } : {}),
      ...(emailError ? { emailErrorStatus: emailError.status ?? null } : {}),
      siteUrlSet: Boolean(cleanEnv(process.env.NEXT_PUBLIC_SITE_URL)),
      turnstileConfigured: turnstileConfigured(),
      walletReady,
      clubkonnectConfigured: clubkonnectConfigured(),
      vtyieldConfigured: vtyieldConfigured(),
      vtuReady,
      supportReady: supportReadyValue,
      supportLatestReady,
      adminAuditReady,
      perfIndexesReady,
      // Boolean only — bot token/webhook secret never reported.
      telegramConfigured: telegramConfigured(),
      // ready + sanitised "<step>:<code>" diagnostic (see
      // telegramCustomersProbe): PGRST205/42P01 = table missing
      // in API schema, 42703 = column missing, 42501 = permission.
      ...(await telegramCustomersProbe()
        .then((s) => ({ telegramCustomersReady: s.ready, telegramCustomersErrorCode: s.errorCode }))
        .catch(() => ({ telegramCustomersReady: false, telegramCustomersErrorCode: "unknown" }))),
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
      // 11 = Phase 3: Telegram-code sign-in on new devices
      // (trusted device 30d, no authenticator required), agent
      // ticket scoping (own + unassigned; admin all + chats +
      // audit), admin unlink/force-logout, Telegram update
      // dedupe, ownership tightening, VTU atomic claim.
      // 12 = Support Telegram bot restructured like Admin bot v2:
      // dashboard/needs/mine/unassigned/lookup/settings keyboard,
      // spaced cards, pagination/search, ticket detail thread,
      // internal notes, quick replies, masked lookup, resend/
      // requery with confirm, private-chat guard.
      // 13 = customer Telegram support on the support bot;
      // 14 = human-only plain chat; 15 = email/Skip, New/My/
      // Close buttons + ticket ref restored, first message
      // gets "assigned to an agent shortly" reassurance,
      // agent replies stay plain human text.
      supportVersion: 20,
      // 1 = Phase 3+4+5 (support/security simplified, UX/SEO/
      // copy ticket-first + public data/airtime, polish).
      phase345Version: 1,
      // 1 = Phase 1 speed (immutable asset cache, one header
      // bootstrap, parallel/server data, guest login links,
      // skeletons, 150ms fade) + Phase 2 money (demo fail-closed,
      // paid-unfulfilled wallet refund + alerts, order idempotency,
      // crypto order codes, order-page rate limit, fetch timeouts).
      speedMoneyVersion: 2,
      // Store Builder: 1 free seller stores, 2 payments, 3 plans.
      sellerStoreVersion: SELLER_STORE_VERSION,
      sellerVaultReady: await sellerVaultReady().catch(() => false),
      sellerEarningsReady: await sellerEarningsStatus().catch(() => false),
      ...(await sellerStoresStatus()
        .then((s) => ({ sellerStoresReady: s.ready, sellerStoresErrorCode: s.errorCode }))
        .catch(() => ({ sellerStoresReady: false, sellerStoresErrorCode: "unknown" }))),
      // Admin Telegram bot (separate from support bot): booleans only.
      adminTelegramConfigured: adminTelegramConfigured(),
      adminBotVersion: ADMIN_BOT_VERSION,
      seoVersion: 2,
      // 1 = design-polish pass 2026-12-20 (fit/search/tap targets,
      // theme-token colours, static balance, transform-only Boost
      // tracker, no looping skeleton/pulse).
      designVersion: 33,
      sectionsVersion: 1,
      sections: await getSections().catch(() => DEFAULT_SECTIONS),
      pinVersion: PIN_VERSION,
      pinReady: await pinReady().catch(() => false),
      // SMM/Boost: booleans only, hidden/off until proven.
      smmVersion: SMM_VERSION,
      ...(await smmStatus().then(async (s) => {
        const services = await listSmmServices().catch(() => []);
        return { smmConfigured: s.configured, smmReady: s.ready, smmEnabled: s.enabled,
          smmServicesOn: services.filter((x) => x.active).length,
          smmOrderableTotal: services.filter((x) => smmServiceOrderable(x)).length,
          smmAutoOffCount: Object.keys(s.settings.stability?.autoOff ?? {}).length };
      }).catch(() => ({ smmConfigured: false, smmReady: false, smmEnabled: false }))),
      smsVersion: SMS_VERSION,
      ...(await smsStatus().then((s) => ({ smsConfigured: s.configured, smsReady: s.ready, smsEnabled: s.enabled, smsOptions: s.options }))
        .catch(() => ({ smsConfigured: false, smsReady: false, smsEnabled: false, smsOptions: 0 }))),
      ...(await adminTelegramStatus()
        .then((s) => ({ adminTelegramReady: s.ready, adminTelegramErrorCode: s.errorCode }))
        .catch(() => ({ adminTelegramReady: false, adminTelegramErrorCode: "unknown" }))),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
