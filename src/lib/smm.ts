import { randomHex } from "./crypto-util";
import { allowDemoMode } from "./demo-guard";
import { cleanEnv, isSupabaseConfigured, sbDelete, sbInsert, sbSelect, sbUpdate, sbUpsert } from "./supabase";
import { creditWallet, debitWallet, walletOwnerId, InsufficientBalanceError, formatKobo } from "./wallet";
import { notifyAdminTelegramAlert } from "./admin-telegram-core";
import { alertProviderFloatLow } from "./provider-float-alert";
import { classifyProviderFailure, cleanCustomerMessage } from "./customer-messages";
import { validateSmmLinkForService, SmmLinkError } from "./smm-link";
export { InsufficientBalanceError };

/**
 * SMM / Boost — ReallySimpleSocial Perfect Panel API v2.
 * Provider API page verified by the owner 2026-12-19:
 * POST https://reallysimplesocial.com/api/v2, form params key+action.
 * actions: services | add(service,link,quantity) -> {order} |
 * status(order|orders) -> {charge,start_count,status,remains,
 * currency} | refill(order|orders) | refill_status(refill|refills)
 * | cancel(orders) | balance -> {balance,currency}.
 * Service rows: {service,name,type,category,rate,min,max,refill,
 * cancel}; rate is per 1,000 in the provider API currency named
 * by the balance reply — never assumed from a dashboard display.
 *
 * Hidden/off until ALL: env SMM_ENABLED=true, admin settings
 * enabled, SMM_API_KEY set, SQL run, FX > 0, service active.
 * Money: pending row -> idempotent wallet debit -> provider add.
 * Definite provider error -> full auto-refund. Timeout/unknown ->
 * pending_review, NO refund, NO resend (add is not idempotent).
 * Partial/cancelled -> refund undelivered share once.
 * Never ask for a social password: public link/username only.
 */
export const SMM_VERSION = 26; // 26 = service search across platforms + price-first dropdown (no clipped price)
/** A provider can return remains=0 / start_count=0 as a placeholder before
 * delivery starts (likes order showed Completed 10/10 instantly,
 * 2026-12-19). A remains=0 is only trusted as "fully delivered"
 * with evidence: provider status Completed, a previously observed
 * remains>0 dropping to 0, or this much time elapsed. */
export const SMM_REMAINS_ZERO_MIN_AGE_MS = 120_000;
/** Completed orders younger than this are re-checked against the
 * provider so a false auto-complete can reopen to Processing. */
export const SMM_COMPLETED_RECHECK_MS = 30 * 60_000;
/** Customer cancel + no delivery for this long => force-refund undelivered part even if provider never flips status. */
export const SMM_CANCEL_FORCE_AFTER_MS = 20 * 60_000;
export const SMM_MIN_MARGIN_PERCENT = 15;
/** Stability protection (2026-12-20, owner: all services on, weak
 * ones off automatically). A processing order with NO progress
 * (remains unknown or still the full quantity) for this long is
 * "stuck" for health scoring; at the force-cancel age we attempt
 * provider cancel and refund the undelivered share. Any order
 * still processing with remains > 0 past the hard age is also
 * cancelled/refunded for the remainder, so customer money is
 * never trapped in a dead service. */
export const SMM_STUCK_NO_PROGRESS_MS = 6 * 60 * 60_000;
export const SMM_STUCK_FORCE_CANCEL_MS = 12 * 60 * 60_000;
export const SMM_PROCESSING_HARD_CANCEL_MS = 72 * 60 * 60_000;
export const SMM_STABILITY_WINDOW_MS = 14 * 24 * 60 * 60_000; // of provider cost; owner default markup is 30%
export const SMM_PLATFORMS = [
  { id: "instagram", label: "Instagram", hosts: ["instagram.com"] },
  { id: "tiktok", label: "TikTok", hosts: ["tiktok.com"] },
  { id: "youtube", label: "YouTube", hosts: ["youtube.com", "youtu.be"] },
  { id: "x", label: "X", hosts: ["x.com", "twitter.com"] },
  { id: "facebook", label: "Facebook", hosts: ["facebook.com", "fb.com", "fb.watch"] },
  { id: "telegram", label: "Telegram", hosts: ["t.me", "telegram.me"] },
] as const;
export type SmmPlatform = (typeof SMM_PLATFORMS)[number]["id"] | "other";
export interface SmmSettings {
  enabled: boolean; markupPercent: number; markupFixedKobo: number; pricingVersion?: number;
  fxNgnPerUnit: number; providerCurrency: string; providerHost?: string;
  platforms: Record<string, boolean>;
  /** Stability protection state, stored in the settings JSON so
   * no SQL migration is needed. autoOff = quarantined services
   * (bulk switch-on skips them; a manual per-service switch-on
   * revives one and health then counts only newer orders). */
  stability?: {
    autoOff?: Record<string, { reason: string; at: string; score: number | null }>;
    revived?: Record<string, string>;
    lastSweepAt?: string;
    allOnAt?: string;
  };
}
export const DEFAULT_SMM_SETTINGS: SmmSettings = {
  enabled: false, markupPercent: 30, markupFixedKobo: 0, fxNgnPerUnit: 0, pricingVersion: 3,
  providerCurrency: "",
  platforms: { instagram: true, tiktok: true, youtube: true, x: true, facebook: true, telegram: true },
};
export interface SmmService {
  providerServiceId: string; name: string; category: string; platform: string;
  serviceType: string; rate: number; minQty: number; maxQty: number;
  refill: boolean; cancel: boolean; active: boolean; syncedAt?: string;
}
export interface SmmOrder {
  id: string; reference: string; userId: string; email: string;
  providerServiceId: string; serviceName: string; platform: string;
  link: string; quantity: number; amountKobo: number; costKobo: number;
  refundedKobo: number; status: string; providerOrderId: string | null;
  startCount: number | null; remains: number | null;
  refillId: string | null; refillStatus: string | null;
  message: string | null; createdAt: string; updatedAt?: string;
}
export class SmmError extends Error { status: number; constructor(m: string, s = 400) { super(m); this.status = s; } }

export const smmApiUrl = () => cleanEnv(process.env.SMM_API_URL) || "https://reallysimplesocial.com/api/v2";
export const smmConfiguredProviderHost = () => {
  try { return new URL(smmApiUrl()).hostname.toLowerCase(); } catch { return ""; }
};
/** Stored catalogue/settings belong to the configured provider only
 * after a sync from that exact host. Until then Boost is blocked:
 * service IDs overlap between providers and stale currency/FX must
 * never price the new provider's catalogue. */
export const smmProviderSyncRequired = (s: SmmSettings) => {
  const host = smmConfiguredProviderHost();
  return Boolean(host && String(s.providerHost || "").toLowerCase() !== host);
};
export const smmConfigured = () => Boolean(cleanEnv(process.env.SMM_API_KEY));
export const smmEnvEnabled = () => cleanEnv(process.env.SMM_ENABLED).toLowerCase() === "true";
export const smmMockMode = () => allowDemoMode() && cleanEnv(process.env.SMM_MOCK) === "true";

const g = globalThis as any;
const demo = (g.__smmDb ??= { settings: { ...DEFAULT_SMM_SETTINGS }, services: [] as SmmService[], orders: [] as SmmOrder[] });
const isSetupErr = (e: any) => /smm_|relation .* does not exist|could not find|PGRST205|42703|42501/i.test(String(e?.message ?? e) + String(e?.code ?? ""));

export function detectPlatform(text: string): string {
  const t = ` ${text.toLowerCase()} `;
  // Word-boundary match: plain includes("x") misclassified any
  // service containing the letter x (e.g. "Max") as platform X.
  for (const p of SMM_PLATFORMS) {
    if (p.id === "x") continue;
    if (t.includes(p.id)) return p.id;
  }
  if (/\btwitter\b/.test(t) || /(^|[\s|[\](\-])x([\s|[\])\-:]|$)/.test(t)) return "x";
  return "other";
}
export function validateSmmLink(platform: string, raw: string, serviceName = "", category = ""): string {
  try { return validateSmmLinkForService(platform, raw, serviceName, category); }
  catch (e) { throw new SmmError(e instanceof SmmLinkError ? e.message : "That link is not valid for this service."); }
}
/**
 * Short share links (vm./vt.tiktok.com, fb.watch) carry no post ID,
 * and many provider backends parse the ID out of the link itself —
 * the order is accepted, then sits pending at 0% forever. Resolve
 * the redirect server-side and send the canonical post URL instead.
 * SSRF-safe: only known short hosts are fetched, redirects are
 * followed manually (max 3), and the final URL must re-validate
 * for the same platform/service. On any failure the original
 * (already validated) link is sent unchanged.
 */
const SHORT_HOSTS = new Set(["vm.tiktok.com", "vt.tiktok.com", "fb.watch"]);
export async function canonicaliseSmmLink(platform: string, link: string, serviceName = "", category = ""): Promise<string> {
  let host = "";
  try { host = new URL(link).hostname.toLowerCase(); } catch { return link; }
  if (!SHORT_HOSTS.has(host)) {
    // Strip tracking query where the ID is in the path (never for
    // youtube watch?v= / facebook profile.php?id= style links).
    if (["tiktok", "instagram", "x", "telegram"].includes(platform)) {
      try { const u = new URL(link); u.search = ""; u.hash = ""; return u.toString(); } catch { return link; }
    }
    return link;
  }
  let current = link;
  for (let hop = 0; hop < 3; hop++) {
    let res: Response;
    try {
      res = await fetch(current, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(5000) });
    } catch { return link; }
    const loc = res.headers.get("location");
    if (!loc || res.status < 300 || res.status >= 400) return link;
    let next: URL;
    try { next = new URL(loc, current); } catch { return link; }
    if (next.protocol !== "https:") return link;
    current = next.toString();
    if (!SHORT_HOSTS.has(next.hostname.toLowerCase())) break;
  }
  try {
    const clean = new URL(current); clean.hash = "";
    if (platform === "tiktok") clean.search = "";
    return validateSmmLink(platform, clean.toString(), serviceName, category);
  } catch { return link; }
}
/** Cost in kobo for qty at rate-per-1000, converted by admin FX. */
export const smmCostKobo = (rate: number, qty: number, fx: number) =>
  fx > 0 ? Math.ceil((rate / 1000) * qty * fx * 100) : 0;
/**
 * Provider API currency is read from the balance reply on every
 * sync; it is never assumed from a website/dashboard display.
 * ReallySimpleSocial is expected to return NGN, in which case
 * conversion is exactly 1. Floors are a generic safety guard for
 * known foreign currencies so a stale conversion can never price
 * rates below cost after a provider switch.
 */
export const SMM_FX_FLOOR: Record<string, number> = { NGN: 1, USD: 1700 };
/** Approx NGN value for admin display only. */
export const SMM_APPROX_NGN: Record<string, number> = { NGN: 1, USD: 1500 };
export const smmFxFloor = (currency: string) => SMM_FX_FLOOR[String(currency || "").toUpperCase()] ?? 0;
export function smmBalanceDisplay(balance: { balance: string; currency: string } | null): string {
  if (!balance) return "unavailable";
  const cur = String(balance.currency || "").toUpperCase();
  const amt = Number(balance.balance);
  const approx = SMM_APPROX_NGN[cur];
  const base = `${Number.isFinite(amt) ? amt.toLocaleString("en-GB", { maximumFractionDigits: 4 }) : balance.balance} ${cur || ""}`.trim();
  if (!approx || cur === "NGN" || !Number.isFinite(amt)) return base;
  return `${base} (≈ ₦${Math.round(amt * approx).toLocaleString("en-GB")})`;
}
/** Pricing is safe only with a real FX for the provider currency and a real margin. */
export const smmPricingSafe = (s: SmmSettings) =>
  !smmProviderSyncRequired(s) &&
  String(s.providerCurrency || "").trim() !== "" &&
  s.fxNgnPerUnit > 0 && s.markupPercent >= SMM_MIN_MARGIN_PERCENT &&
  // NGN rates convert at exactly 1; a stale foreign-currency
  // conversion must never inflate or distort naira pricing.
  (String(s.providerCurrency).toUpperCase() !== "NGN" || s.fxNgnPerUnit === 1) &&
  // Known provider currency with FX below its floor = wrong-currency
  // pricing. Block, never sell at a loss.
  (smmFxFloor(s.providerCurrency) === 0 || s.fxNgnPerUnit >= smmFxFloor(s.providerCurrency));
export const smmPricingError = (s: SmmSettings) => {
  if (smmProviderSyncRequired(s))
    return "Provider changed — sync services first. Sync reads the real provider currency, removes the old catalogue and keeps Boost off until pricing is safe.";
  const cur = String(s.providerCurrency || "").toUpperCase();
  if (cur === "NGN" && s.fxNgnPerUnit !== 1)
    return "Provider rates are in NGN, so conversion (FX) must be exactly 1. Sync services to set it safely — Boost stays off until pricing is safe.";
  const floor = smmFxFloor(cur);
  if (floor > 0 && s.fxNgnPerUnit < floor)
    return `Provider rates are in ${cur}, so conversion (FX) must be at least ${floor} NGN per ${cur} (currently ${s.fxNgnPerUnit || "not set"}). Sync services to set it safely — Boost stays off until pricing is safe.`;
  if (s.fxNgnPerUnit <= 0)
    return "Set FX first — sync services so the provider currency is read, then conversion is set from it. Boost stays off until pricing is safe.";
  return `Markup must be at least ${SMM_MIN_MARGIN_PERCENT}% so we never sell at or below cost.`;
};
/**
 * Fixed sell rate per 1,000 (owner rule, 2026-12-20): provider
 * cost per 1,000 × 1.30 at the default 30% markup, rounded to the
 * nearest ₦1 once, at the per-1,000 level. This is the rate shown
 * to customers ("₦754 per 1,000").
 */
export function smmSellRatePer1000Kobo(rate: number, s: SmmSettings): number {
  if (!(rate > 0) || !(s.fxNgnPerUnit > 0)) return 0;
  const costPer1000Ngn = rate * s.fxNgnPerUnit;
  const sellPer1000Ngn = Math.round(costPer1000Ngn * (1 + Math.max(0, s.markupPercent) / 100));
  return Math.max(100, sellPer1000Ngn * 100); // at least ₦1 per 1,000
}
/**
 * Quantity price is strictly proportional to the fixed sell rate,
 * exact to the kobo: sellRate × qty / 1,000, with NO rounding to
 * whole naira (owner rule, 2026-12-20). E.g. a ₦754/1,000 service
 * costs ₦7.54 for 10, ₦15.08 for 20, ₦37.70 for 50, ₦75.40 for
 * 100, ₦377 for 500, ₦754 for 1,000 — the wallet is charged that
 * exact kobo amount and the quote displays it with 2 decimals.
 * There is NO per-order profit floor and NO fixed fee. Profit is
 * proportional too (~30% of cost at the default markup).
 * Only guard: if kobo rounding on a tiny quantity of a very cheap
 * service would land at/below the exact provider cost, step up by
 * 1 kobo so we never sell at a loss.
 * Returns 0 when FX is unset (cannot price).
 */
export function smmPriceKobo(rate: number, qty: number, s: SmmSettings): number {
  const sellRateKobo = smmSellRatePer1000Kobo(rate, s);
  if (!sellRateKobo || !(qty > 0)) return 0;
  const proportionalKobo = Math.round((sellRateKobo * qty) / 1000);
  const costKobo = smmCostKobo(rate, qty, s.fxNgnPerUnit);
  if (proportionalKobo > costKobo) return proportionalKobo;
  return costKobo + 1;
}
export const smmProfitKobo = (rate: number, qty: number, s: SmmSettings) => {
  const price = smmPriceKobo(rate, qty, s);
  return price ? price - smmCostKobo(rate, qty, s.fxNgnPerUnit) : 0;
};
export const maskSmmLink = (link: string) => {
  try { const u = new URL(link); const path = u.pathname.replace(/\/$/, ""); return `${u.hostname}${path.length > 18 ? path.slice(0, 18) + "…" : path}`; }
  catch { return link.length > 24 ? link.slice(0, 24) + "…" : link; }
};

const svcRow = (r: any): SmmService => ({
  providerServiceId: String(r.provider_service_id), name: r.name, category: r.category ?? "",
  platform: r.platform ?? "other", serviceType: r.service_type ?? "Default",
  rate: Number(r.rate), minQty: Number(r.min_qty), maxQty: Number(r.max_qty),
  refill: r.refill === true, cancel: r.cancel === true, active: r.active === true,
  syncedAt: r.synced_at,
});
/* "cancelling" is a VIRTUAL status. The live smm_orders check
   constraint (supabase/smm.sql as originally run) does not allow
   it, so persisting it made every cancel save throw a constraint
   violation -> generic 500 "Something went wrong" (2026-12-19).
   Cancel intent is stored as status='processing' + the
   "Cancel requested" message, and mapped back to "cancelling"
   here. No SQL re-run needed; smm.sql now also allows the value
   for any future direct use. */
export const SMM_CANCEL_MESSAGE_PREFIX = "Cancel requested";
const ordRow = (r: any): SmmOrder => ({
  id: String(r.id), reference: r.reference, userId: String(r.user_id), email: r.email,
  providerServiceId: String(r.provider_service_id), serviceName: r.service_name,
  platform: r.platform ?? "other", link: r.link, quantity: Number(r.quantity),
  amountKobo: Number(r.amount_kobo), costKobo: Number(r.cost_kobo ?? 0),
  refundedKobo: Number(r.refunded_kobo ?? 0),
  status: (r.status === "processing" || r.status === "pending")
    && String(r.message ?? "").startsWith(SMM_CANCEL_MESSAGE_PREFIX)
    ? "cancelling" : r.status,
  providerOrderId: r.provider_order_id ?? null,
  startCount: r.start_count == null ? null : Number(r.start_count),
  remains: r.remains == null ? null : Number(r.remains),
  refillId: r.refill_id ?? null, refillStatus: r.refill_status ?? null,
  message: r.message ?? null, createdAt: r.created_at, updatedAt: r.updated_at,
});

export async function getSmmSettings(): Promise<{ settings: SmmSettings; setupPending: boolean }> {
  if (!isSupabaseConfigured()) return { settings: demo.settings, setupPending: false };
  try {
    const rows = await sbSelect("smm_settings", { select: "*", key: "eq.main", limit: "1" });
    const stored = rows[0]?.value ?? {};
    // Pricing v2 (2026-12-19): owner asked for lower customer prices.
    // A stored 50% markup from before this change is the old default,
    // so it becomes 30% until the owner explicitly saves a markup
    // (adminSaveSmmSettings stamps pricingVersion, after which any
    // saved value — including 50 — is respected as chosen).
    const migrated = stored.pricingVersion == null && Number(stored.markupPercent) === 50
      ? { ...stored, markupPercent: 30 } : stored;
    return { settings: { ...DEFAULT_SMM_SETTINGS, ...migrated, platforms: { ...DEFAULT_SMM_SETTINGS.platforms, ...(stored.platforms ?? {}) } }, setupPending: false };
  } catch (e) { if (isSetupErr(e)) return { settings: { ...DEFAULT_SMM_SETTINGS }, setupPending: true }; throw e; }
}
export async function smmStatus() {
  const { settings, setupPending } = await getSmmSettings().catch(() => ({ settings: { ...DEFAULT_SMM_SETTINGS }, setupPending: true }));
  const ready = !setupPending;
  const enabled = Boolean(smmEnvEnabled() && settings.enabled && (smmConfigured() || smmMockMode()) && ready && smmPricingSafe(settings));
  return { version: SMM_VERSION, configured: smmConfigured() || smmMockMode(), ready, enabled, envEnabled: smmEnvEnabled(), settings, setupPending, pricingSafe: smmPricingSafe(settings), providerHost: smmConfiguredProviderHost(), syncRequired: smmProviderSyncRequired(settings) };
}
export async function listSmmServices(activeOnly = false): Promise<SmmService[]> {
  if (!isSupabaseConfigured()) return demo.services.filter((s: SmmService) => !activeOnly || s.active);
  try {
    // PostgREST caps every response at 1,000 rows (max-rows),
    // whatever limit we ask for. A large catalogue ordered by
    // platform.asc can put facebook/instagram/other in the
    // first 1,000 — TikTok/YouTube/X/Telegram never reached the
    // admin list or search (2026-12-19). Page through with
    // offset until a short page; stable order incl. unique id.
    const PAGE = 1000;
    const all: any[] = [];
    for (let offset = 0; offset < 10000; offset += PAGE) {
      const q: any = {
        select: "*", order: "platform.asc,name.asc,provider_service_id.asc",
        limit: String(PAGE), offset: String(offset),
      };
      if (activeOnly) q.active = "eq.true";
      const rows = await sbSelect("smm_services", q);
      all.push(...rows);
      if (rows.length < PAGE) break;
    }
    return all.map(svcRow);
  } catch (e) { if (isSetupErr(e)) return []; throw e; }
}
async function findSmmService(providerServiceId: string): Promise<SmmService | null> {
  if (!isSupabaseConfigured()) return demo.services.find((x: SmmService) => x.providerServiceId === providerServiceId) ?? null;
  try {
    const rows = await sbSelect("smm_services", { select: "*", provider_service_id: `eq.${providerServiceId}`, limit: "1" });
    return rows[0] ? svcRow(rows[0]) : null;
  } catch (e) { if (isSetupErr(e)) return null; throw e; }
}
export async function listSmmOrders(userId?: string, limit = 50): Promise<SmmOrder[]> {
  if (!isSupabaseConfigured()) return demo.orders.filter((o: SmmOrder) => !userId || o.userId === userId).slice(0, limit);
  try {
    const q: any = { select: "*", order: "created_at.desc", limit: String(limit) };
    if (userId) q.user_id = `eq.${userId}`;
    return (await sbSelect("smm_orders", q)).map(ordRow);
  } catch (e) { if (isSetupErr(e)) return []; throw e; }
}
async function findOrder(reference: string): Promise<SmmOrder | null> {
  if (!isSupabaseConfigured()) return demo.orders.find((o: SmmOrder) => o.reference === reference) ?? null;
  const rows = await sbSelect("smm_orders", { select: "*", reference: `eq.${reference}`, limit: "1" });
  return rows[0] ? ordRow(rows[0]) : null;
}
async function saveOrder(o: SmmOrder): Promise<SmmOrder> {
  o.updatedAt = new Date().toISOString();
  if (!isSupabaseConfigured()) {
    const i = demo.orders.findIndex((x: SmmOrder) => x.reference === o.reference);
    if (i >= 0) demo.orders[i] = o; else demo.orders.unshift(o);
    return o;
  }
  const row = {
    reference: o.reference, user_id: o.userId, email: o.email,
    provider_service_id: o.providerServiceId, service_name: o.serviceName,
    platform: o.platform, link: o.link, quantity: o.quantity,
    amount_kobo: o.amountKobo, cost_kobo: o.costKobo, refunded_kobo: o.refundedKobo,
    // Never persist the virtual "cancelling" status (see ordRow):
    // the DB constraint rejects it. Intent lives in the message.
    status: o.status === "cancelling" ? "processing" : o.status,
    provider_order_id: o.providerOrderId,
    start_count: o.startCount, remains: o.remains,
    refill_id: o.refillId, refill_status: o.refillStatus, message: o.message,
    updated_at: new Date().toISOString(),
  };
  const rows = await sbUpsert("smm_orders", [row], "reference");
  return ordRow(rows[0]);
}

/* ---- provider (Perfect Panel v2) ---- */
interface ProviderReply { ok: boolean; unknown?: boolean; data?: any; error?: string }
async function providerCall(params: Record<string, string>, timeoutMs = 20000): Promise<ProviderReply> {
  if (smmMockMode()) return mockProvider(params);
  if (!smmConfigured()) return { ok: false, error: "SMM provider is not set up yet." };
  try {
    const body = new URLSearchParams({ key: cleanEnv(process.env.SMM_API_KEY), ...params });
    const res = await fetch(smmApiUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body, signal: AbortSignal.timeout(timeoutMs),
    });
    const text = await res.text();
    let data: any = null;
    try { data = JSON.parse(text); } catch { /* non-JSON */ }
    if (!res.ok) return { ok: false, unknown: res.status >= 500, error: data?.error || `Provider error (${res.status}).` };
    if (data && typeof data === "object" && !Array.isArray(data) && data.error)
      return { ok: false, error: String(data.error) };
    // Perfect Panel batch actions (cancel/refill) reply with an
    // ARRAY whose items can carry their own error, e.g.
    // [{order:123,error:"..."}]. Ignoring that made a rejected
    // cancel look accepted, then status stayed "processing"
    // forever and the customer could never cancel (2026-12-19).
    if (Array.isArray(data)) {
      // Some Perfect Panel providers nest the error:
      // [{order:9,cancel:{error:"..."}}]. Checking only x.error made a
      // REJECTED cancel look accepted: we refunded locally while
      // the provider order stayed Processing, remains 800.
      const nestedErr = (x: any) => x?.error || x?.cancel?.error || x?.refill?.error;
      const bad = data.find((x: any) => x && typeof x === "object" && nestedErr(x));
      if (bad) return { ok: false, data, error: String(nestedErr(bad)) };
    }
    if (data && typeof data === "object" && (data.cancel?.error || data.refill?.error))
      return { ok: false, data, error: String(data.cancel?.error || data.refill?.error) };
    return { ok: true, data };
  } catch {
    return { ok: false, unknown: true, error: "Provider did not respond in time." };
  }
}
const mockOrders = new Map<string, any>();
function mockProvider(params: Record<string, string>): ProviderReply {
  switch (params.action) {
    case "services": return { ok: true, data: [
      { service: 101, name: "Instagram Likes [Refill]", type: "Default", category: "Instagram Likes", rate: "0.90", min: "50", max: "10000", refill: true, cancel: true },
      { service: 102, name: "TikTok Views", type: "Default", category: "TikTok Views", rate: "0.20", min: "100", max: "100000", refill: false, cancel: false },
      { service: 103, name: "YouTube Views", type: "Default", category: "YouTube Views", rate: "2.50", min: "100", max: "50000", refill: true, cancel: true },
    ]};
    case "balance": return { ok: true, data: { balance: "2500.00000", currency: "NGN" } };
    case "add": { const id = String(900000 + mockOrders.size + 1); mockOrders.set(id, { ...params }); return { ok: true, data: { order: Number(id) } }; }
    case "status": return { ok: true, data: { charge: "0.10000", start_count: "100", status: "Completed", remains: "0", currency: "USD" } };
    case "refill": return { ok: true, data: { refill: 501 } };
    case "refill_status": return { ok: true, data: { status: "Completed" } };
    case "cancel": return { ok: true, data: [{ order: Number(params.orders), cancel: 1 }] };
    default: return { ok: false, error: "Unknown action" };
  }
}
export async function smmProviderBalance(): Promise<{ balance: string; currency: string } | null> {
  const r = await providerCall({ action: "balance" });
  if (!r.ok || !r.data) return null;
  return { balance: String(r.data.balance ?? "0"), currency: String(r.data.currency ?? "") };
}

/* ---- admin ---- */
export async function adminSyncSmmServices(): Promise<{ synced: number; deactivated: number; removed: number; providerChanged: boolean; currency: string; fxNgnPerUnit: number; platforms: Record<string, number> }> {
  const [r, bal, current] = await Promise.all([
    providerCall({ action: "services" }),
    smmProviderBalance().catch(() => null),
    getSmmSettings().catch(() => ({ settings: { ...DEFAULT_SMM_SETTINGS }, setupPending: false })),
  ]);
  if (!r.ok || !Array.isArray(r.data)) throw new SmmError(r.error || "Could not fetch provider services.", 502);
  const currency = String(bal?.currency || "").trim().toUpperCase();
  if (!currency)
    throw new SmmError("Could not read the provider balance currency — nothing changed. Check the provider key and sync again.", 502);
  const host = smmConfiguredProviderHost();
  if (!host) throw new SmmError("Provider API URL is not valid — nothing changed.", 502);
  const existingList = await listSmmServices();
  const existing = new Map(existingList.map((s) => [s.providerServiceId, s]));
  // Provider switch detection: the stored catalogue was synced
  // from another host (or has no recorded host). IDs overlap
  // between providers, so on a switch EVERY synced service starts
  // OFF and Boost admin-enable is forced OFF — old on-choices must
  // never carry onto the new provider's services.
  const prev = current.settings;
  const providerChanged = existingList.length > 0 && smmProviderSyncRequired(prev);
  const rows = r.data.slice(0, 10000).map((s: any) => {
    const id = String(s.service);
    const platform = detectPlatform(`${s.category ?? ""} ${s.name ?? ""}`);
    return {
      provider_service_id: id, name: String(s.name ?? `Service ${id}`).slice(0, 300),
      category: String(s.category ?? "").slice(0, 200), platform,
      service_type: String(s.type ?? "Default").slice(0, 80),
      rate: Number(s.rate) || 0, min_qty: Math.max(1, Number(s.min) || 1),
      max_qty: Math.max(1, Number(s.max) || 100000),
      refill: s.refill === true, cancel: s.cancel === true,
      active: providerChanged ? false : (existing.get(id)?.active ?? false),
      synced_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    };
  }).filter((s: any) => s.rate > 0);
  if (!rows.length) throw new SmmError("Provider returned no usable services — nothing changed.", 502);
  const newIds = new Set(rows.map((x: any) => x.provider_service_id));
  // Services missing from the current provider catalogue are first
  // switched OFF, then removed from the catalogue. Keeping them
  // would let a later bulk switch reactivate an old provider ID
  // against the new provider. Order history is stored separately
  // with its own service snapshot, so it is not affected.
  const stale = existingList.filter((s) => !newIds.has(s.providerServiceId));
  if (!isSupabaseConfigured()) {
    demo.services = rows.map((r: any) => svcRow(r));
  } else {
    for (let i = 0; i < rows.length; i += 500)
      await sbUpsert("smm_services", rows.slice(i, i + 500), "provider_service_id");
    for (let i = 0; i < stale.length; i += 100) {
      const ids = stale.slice(i, i + 100).map((s) => s.providerServiceId);
      const filter = { provider_service_id: `in.(${ids.join(",")})` };
      await sbUpdate("smm_services", filter,
        { active: false, updated_at: new Date().toISOString() });
      await sbDelete("smm_services", filter);
    }
  }
  // Currency + FX from the REAL provider balance reply. NGN is
  // exactly 1. A known foreign currency is raised to its safety
  // floor. An unknown/new currency resets FX to 0 so pricing stays
  // blocked until admin sets a real conversion.
  const floor = smmFxFloor(currency);
  const sameCurrency = String(prev.providerCurrency || "").toUpperCase() === currency;
  const fx = currency === "NGN" ? 1
    : floor > 0 ? Math.max(sameCurrency ? prev.fxNgnPerUnit : 0, floor)
    : sameCurrency && !providerChanged ? prev.fxNgnPerUnit : 0;
  await adminSaveSmmSettings({
    providerCurrency: currency,
    providerHost: host,
    fxNgnPerUnit: fx,
    ...(providerChanged ? { enabled: false, stability: {} } : {}),
  });
  const platforms: Record<string, number> = {};
  for (const r of rows) platforms[r.platform] = (platforms[r.platform] ?? 0) + 1;
  return { synced: rows.length, deactivated: stale.length, removed: stale.length, providerChanged, currency, fxNgnPerUnit: fx, platforms };
}
export async function adminSaveSmmSettings(patch: Partial<SmmSettings>): Promise<SmmSettings> {
  const { settings, setupPending } = await getSmmSettings();
  if (setupPending && isSupabaseConfigured()) throw new SmmError("Run supabase/smm.sql first.", 503);
  const next: SmmSettings = {
    ...settings, ...patch,
    markupPercent: Math.min(1000, Math.max(0, Number(patch.markupPercent ?? settings.markupPercent) || 0)),
    // Fixed per-order fees are removed (2026-12-20): pricing is a
    // fixed sell rate per 1,000, strictly proportional by quantity.
    markupFixedKobo: 0,
    fxNgnPerUnit: String(patch.providerCurrency ?? settings.providerCurrency).toUpperCase() === "NGN"
      ? 1
      : Math.max(0, Number(patch.fxNgnPerUnit ?? settings.fxNgnPerUnit) || 0),
    platforms: { ...settings.platforms, ...(patch.platforms ?? {}) },
    pricingVersion: 3,
  };
  if (patch.markupPercent != null && next.markupPercent < SMM_MIN_MARGIN_PERCENT)
    throw new SmmError(`Markup must be at least ${SMM_MIN_MARGIN_PERCENT}% — we do not sell at or below provider cost.`);
  if (next.enabled && !smmPricingSafe(next)) throw new SmmError(smmPricingError(next));
  if (!isSupabaseConfigured()) { demo.settings = next; return next; }
  await sbUpsert("smm_settings", [{ key: "main", value: next, updated_at: new Date().toISOString() }], "key");
  return next;
}
async function assertSmmPricingSafeToEnable(): Promise<void> {
  const { settings } = await getSmmSettings();
  if (smmPricingSafe(settings)) return;
  // Never repair currency/FX without a catalogue sync: after a
  // provider change the stored service IDs themselves are stale.
  throw new SmmError(smmPricingError(settings));
}
export async function adminSetSmmServiceActive(id: string, active: boolean): Promise<void> {
  if (active) await assertSmmPricingSafeToEnable();
  if (active) {
    // Manual switch-on revives an auto-off (quarantined) service:
    // clear the quarantine and count only orders from now on, so
    // old failures do not instantly switch it off again. It must
    // still prove itself — new failures re-quarantine it.
    const { settings } = await getSmmSettings();
    if (settings.stability?.autoOff?.[id]) {
      const autoOff = { ...settings.stability.autoOff }; delete autoOff[id];
      await adminSaveSmmSettings({ stability: { ...settings.stability, autoOff,
        revived: { ...(settings.stability.revived ?? {}), [id]: new Date().toISOString() } } });
    }
  }
  if (!isSupabaseConfigured()) {
    const s = demo.services.find((x: SmmService) => x.providerServiceId === id);
    if (s) s.active = active;
    return;
  }
  await sbUpdate("smm_services", { provider_service_id: `eq.${id}` }, { active, updated_at: new Date().toISOString() });
}
/**
 * Bulk switch services on/off — all, or one platform.
 * Switching ON is blocked until pricing is safe (FX set, markup
 * >= minimum margin); switching OFF is always allowed.
 * Does not change global env/admin enable: Boost stays hidden
 * until those are separately turned on.
 */
export async function adminBulkSetSmmServicesActive(
  active: boolean, platform?: string
): Promise<{ changed: number; total: number; on: number; platform: string | null; skippedNonOrderable: number; skippedAutoOff: number }> {
  const plat = platform ? String(platform).toLowerCase() : null;
  const known = [...SMM_PLATFORMS.map((p) => p.id as string), "other"];
  if (plat && !known.includes(plat)) throw new SmmError("Unknown platform.");
  if (active) await assertSmmPricingSafeToEnable();
  const all = await listSmmServices();
  const scoped = plat ? all.filter((s) => s.platform === plat) : all;
  // Switching ON only ever enables orderable (Default) services
  // that stability protection has not quarantined. Non-Default
  // types need extra provider params our form does not collect,
  // and auto-off services stay off until manually revived.
  const { settings } = await getSmmSettings();
  const quarantined = settings.stability?.autoOff ?? {};
  const skippedNonOrderable = active ? scoped.filter((s) => !smmServiceOrderable(s)).length : 0;
  const skippedAutoOff = active ? scoped.filter((s) => smmServiceOrderable(s) && quarantined[s.providerServiceId]).length : 0;
  const targets = scoped.filter((s) => s.active !== active
    && (!active || (smmServiceOrderable(s) && !quarantined[s.providerServiceId])));
  if (!isSupabaseConfigured()) {
    for (const t of targets) {
      const s = demo.services.find((x: SmmService) => x.providerServiceId === t.providerServiceId);
      if (s) s.active = active;
    }
  } else {
    for (let i = 0; i < targets.length; i += 100) {
      const ids = targets.slice(i, i + 100).map((t) => t.providerServiceId);
      await sbUpdate(
        "smm_services",
        { provider_service_id: `in.(${ids.join(",")})` },
        { active, updated_at: new Date().toISOString() }
      );
    }
  }
  const after = await listSmmServices();
  const scopedAfter = plat ? after.filter((s) => s.platform === plat) : after;
  return {
    changed: targets.length,
    total: scopedAfter.length,
    on: scopedAfter.filter((s) => s.active).length,
    platform: plat, skippedNonOrderable, skippedAutoOff,
  };
}


/* ---- stability protection: health scoring + auto-off ---- */
export interface SmmServiceHealth {
  providerServiceId: string; score: number | null;
  label: "new" | "proven" | "watch" | "weak" | "auto-off";
  completed: number; partial: number; failed: number; stuck: number;
  autoOffReason: string | null; autoOffAt: string | null;
}
const smmOrderNoProgress = (o: SmmOrder) => o.remains == null || o.remains >= o.quantity;
export const smmOrderStuck = (o: SmmOrder, now = Date.now()) =>
  ["processing", "pending", "cancelling"].includes(o.status)
  && now - new Date(o.createdAt).getTime() >= SMM_STUCK_NO_PROGRESS_MS
  && smmOrderNoProgress(o);
/** Failures that say nothing about the service itself (our float,
 * a bad link, wallet) never count against its health. */
const smmFailureCountsAgainstService = (o: SmmOrder) => {
  const m = String(o.message ?? "").toLowerCase();
  if (/insufficient|wallet debit|service busy|link could not be verified|network busy/.test(m)) return false;
  return ["failed", "refunded", "cancelled"].includes(o.status);
};
/**
 * Health per service from real order outcomes (last 14 days,
 * name-matched so a previous provider's orders with a reused ID
 * never poison the current catalogue; orders before a manual
 * revive are ignored). Score = weighted success rate; auto-off
 * needs a clear pattern, never one unlucky order:
 *  - 2+ definite failures and failures >= completions, or
 *  - 2+ partials making up at least half of finished orders, or
 *  - 2+ stuck (6h+, no progress), or 1 stuck for 24h+, or
 *  - 3+ bad outcomes (failed+partial+stuck) with score under 40.
 */
export function smmServiceHealth(
  services: SmmService[], orders: SmmOrder[], settings: SmmSettings, now = Date.now()
): Map<string, SmmServiceHealth & { autoOffDue: string | null }> {
  const out = new Map<string, SmmServiceHealth & { autoOffDue: string | null }>();
  const byId = new Map(services.map((x) => [x.providerServiceId, x]));
  const agg = new Map<string, { completed: number; partial: number; failed: number; stuck: number; oldestStuckMs: number }>();
  for (const o of orders) {
    const svc = byId.get(o.providerServiceId);
    if (!svc || svc.name !== o.serviceName) continue;
    const age = now - new Date(o.createdAt).getTime();
    if (!(age >= 0) || age > SMM_STABILITY_WINDOW_MS) continue;
    const revivedAt = settings.stability?.revived?.[o.providerServiceId];
    if (revivedAt && new Date(o.createdAt).getTime() <= new Date(revivedAt).getTime()) continue;
    const a = agg.get(o.providerServiceId) ?? { completed: 0, partial: 0, failed: 0, stuck: 0, oldestStuckMs: 0 };
    if (o.status === "completed") a.completed++;
    else if (o.status === "partial") a.partial++;
    else if (smmFailureCountsAgainstService(o)) a.failed++;
    else if (smmOrderStuck(o, now)) { a.stuck++; a.oldestStuckMs = Math.max(a.oldestStuckMs, age); }
    agg.set(o.providerServiceId, a);
  }
  for (const svc of services) {
    const a = agg.get(svc.providerServiceId) ?? { completed: 0, partial: 0, failed: 0, stuck: 0, oldestStuckMs: 0 };
    const finished = a.completed + a.partial + a.failed;
    const score = finished + a.stuck === 0 ? null
      : Math.max(0, Math.min(100, Math.round((100 * (a.completed + 0.5 * a.partial)) / (finished + a.stuck))));
    let due: string | null = null;
    if (a.failed >= 2 && a.failed >= a.completed) due = `${a.failed} failed/refunded orders vs ${a.completed} completed`;
    else if (a.partial >= 2 && a.partial * 2 >= a.completed + a.partial) due = `${a.partial} partial deliveries vs ${a.completed} completed`;
    else if (a.stuck >= 2) due = `${a.stuck} orders stuck 6h+ with no progress`;
    else if (a.stuck >= 1 && a.oldestStuckMs >= 24 * 60 * 60_000) due = `order stuck ${Math.floor(a.oldestStuckMs / 3600000)}h with no progress`;
    else if (a.failed + a.partial + a.stuck >= 3 && score != null && score < 40)
      due = `${a.failed + a.partial + a.stuck} bad outcomes, health score ${score}/100`;
    const q = settings.stability?.autoOff?.[svc.providerServiceId];
    out.set(svc.providerServiceId, {
      providerServiceId: svc.providerServiceId, score,
      label: q ? "auto-off" : score == null ? "new" : a.completed > 0 && score >= 80 ? "proven" : score >= 50 ? "watch" : "weak",
      completed: a.completed, partial: a.partial, failed: a.failed, stuck: a.stuck,
      autoOffReason: q?.reason ?? null, autoOffAt: q?.at ?? null, autoOffDue: due,
    });
  }
  return out;
}
/** Switch off every active service whose health pattern is due,
 * record the reason, and alert admin. Returns what was switched. */
export async function evaluateSmmStability(onlyServiceId?: string): Promise<{ autoOff: { id: string; name: string; reason: string }[] }> {
  const [{ settings }, services, orders] = await Promise.all([
    getSmmSettings(), listSmmServices(), listSmmOrders(undefined, 500),
  ]);
  if (smmProviderSyncRequired(settings)) return { autoOff: [] };
  const health = smmServiceHealth(services, orders, settings);
  const due = services.filter((x) => x.active && smmServiceOrderable(x)
    && (!onlyServiceId || x.providerServiceId === onlyServiceId)
    && health.get(x.providerServiceId)?.autoOffDue);
  if (!due.length) return { autoOff: [] };
  const autoOff = { ...(settings.stability?.autoOff ?? {}) };
  const switched: { id: string; name: string; reason: string }[] = [];
  for (const svc of due) {
    const h = health.get(svc.providerServiceId)!;
    autoOff[svc.providerServiceId] = { reason: h.autoOffDue!, at: new Date().toISOString(), score: h.score };
    switched.push({ id: svc.providerServiceId, name: svc.name, reason: h.autoOffDue! });
  }
  if (!isSupabaseConfigured()) {
    for (const x of due) { const t = demo.services.find((y: SmmService) => y.providerServiceId === x.providerServiceId); if (t) t.active = false; }
  } else {
    for (let i = 0; i < due.length; i += 100)
      await sbUpdate("smm_services", { provider_service_id: `in.(${due.slice(i, i + 100).map((x) => x.providerServiceId).join(",")})` },
        { active: false, updated_at: new Date().toISOString() });
  }
  await adminSaveSmmSettings({ stability: { ...settings.stability, autoOff } });
  for (const x of switched.slice(0, 5))
    await notifyAdminTelegramAlert({ title: "🛡️ Boost service auto-switched OFF (unstable)",
      lines: [x.name, `Service #${x.id}`, `Reason: ${x.reason}`,
        "Customers can no longer buy it. Revive it manually in Admin → Boost if you want to give it another chance."] }).catch(() => {});
  return { autoOff: switched };
}
/**
 * Stability sweep: auto-cancel/refund trapped orders, then
 * auto-off weak services. Throttled via settings timestamp
 * (customer traffic triggers it; admin can force). Max 5 stuck
 * orders per sweep so one run stays fast.
 */
let smmSweepRunning = false;
let smmAutoEnableRunning = false;
export async function sweepSmmStability(force = false): Promise<{ cancelled: number; autoOff: number; skipped?: boolean }> {
  if (smmSweepRunning) return { cancelled: 0, autoOff: 0, skipped: true };
  const { settings } = await getSmmSettings();
  // Owner instruction 2026-12-20: turn ALL orderable services on,
  // with stability protection. Runs exactly once — the first
  // sweep after this deploy, only after protection is live —
  // then allOnAt is stamped and manual switches are respected
  // forever after (bulk-off later is never overridden).
  if (!settings.stability?.allOnAt && !smmAutoEnableRunning && !smmProviderSyncRequired(settings)) {
    smmAutoEnableRunning = true;
    try {
      const r = await adminEnableAllSmmServices();
      await notifyAdminTelegramAlert({ title: "🚀 Boost: all orderable services ON",
        lines: [`${r.on}/${r.orderable} orderable services on (${r.changed} switched on now).`,
          `${r.skippedNonOrderable} non-Default hidden · ${r.skippedAutoOff} auto-off kept off.`,
          "🛡️ Stability protection is watching: weak services auto-off, stuck orders auto-refund."] }).catch(() => {});
      return { cancelled: r.sweepCancelled, autoOff: r.sweepAutoOff };
    } catch { /* pricing not safe etc: fall through to normal sweep, retry later */ }
    finally { smmAutoEnableRunning = false; }
  }
  const last = settings.stability?.lastSweepAt ? new Date(settings.stability.lastSweepAt).getTime() : 0;
  if (!force && Date.now() - last < 15 * 60_000) return { cancelled: 0, autoOff: 0, skipped: true };
  smmSweepRunning = true;
  try {
    await adminSaveSmmSettings({ stability: { ...settings.stability, lastSweepAt: new Date().toISOString() } }).catch(() => {});
    const orders = await listSmmOrders(undefined, 200);
    const now = Date.now();
    const trapped = orders.filter((o) => o.providerOrderId
      && ["processing", "cancelling"].includes(o.status)
      && ((now - new Date(o.createdAt).getTime() >= SMM_STUCK_FORCE_CANCEL_MS && smmOrderNoProgress(o))
        || (now - new Date(o.createdAt).getTime() >= SMM_PROCESSING_HARD_CANCEL_MS && (o.remains ?? o.quantity) > 0))
    ).slice(0, 5);
    let cancelled = 0;
    for (const o of trapped) {
      try {
        const pc = await providerCancel(o.providerOrderId!);
        const refreshed = await refreshSmmOrder(o.reference, undefined, 4000).catch(() => o);
        if (["processing", "cancelling", "pending"].includes(refreshed.status)) {
          await forceRefundUndelivered(refreshed, "stability protection: stuck order auto-cancelled",
            { attempts: pc.attempts, providerStillProcessing: !pc.confirmed });
          cancelled++;
        } else if (["cancelled", "refunded", "partial"].includes(refreshed.status)) cancelled++;
      } catch { /* next sweep retries */ }
    }
    const { autoOff } = await evaluateSmmStability();
    return { cancelled, autoOff: autoOff.length };
  } finally { smmSweepRunning = false; }
}
/**
 * Owner one-tap: stability sweep first (weak services off, stuck
 * orders refunded), then switch ON every orderable service that
 * is not quarantined, and Admin-enable Boost. Non-Default types
 * stay hidden. Env switch remains the owner's separate control.
 */
export async function adminEnableAllSmmServices(): Promise<{
  changed: number; on: number; total: number; orderable: number;
  skippedNonOrderable: number; skippedAutoOff: number;
  sweepCancelled: number; sweepAutoOff: number; enabled: boolean;
}> {
  await assertSmmPricingSafeToEnable();
  const sweep = await sweepSmmStability(true);
  const bulk = await adminBulkSetSmmServicesActive(true);
  const { settings } = await getSmmSettings();
  const next = await adminSaveSmmSettings({ enabled: true,
    stability: { ...settings.stability, allOnAt: new Date().toISOString() } });
  const services = await listSmmServices();
  return {
    changed: bulk.changed, on: services.filter((x) => x.active).length,
    total: services.length, orderable: services.filter((x) => smmServiceOrderable(x)).length,
    skippedNonOrderable: bulk.skippedNonOrderable, skippedAutoOff: bulk.skippedAutoOff,
    sweepCancelled: sweep.cancelled, sweepAutoOff: sweep.autoOff, enabled: next.enabled,
  };
}

/* ---- purchase / status ---- */
async function refundShare(order: SmmOrder, targetRefundKobo: number, reason: string): Promise<SmmOrder> {
  const due = Math.max(0, Math.min(order.amountKobo, targetRefundKobo) - order.refundedKobo);
  if (due > 0) {
    await creditWallet({
      ownerId: order.userId, email: order.email, amountKobo: due,
      reference: `smm-refund:${order.reference}:${order.refundedKobo + due}`,
      type: "refund", description: `Boost refund — ${order.serviceName} (${reason})`,
    });
    order.refundedKobo += due;
  }
  return order;
}
/**
 * Exact server quote for a quantity. Pricing is proportional to
 * the fixed sell rate per 1,000, but the client must still display
 * THIS server price (exact-kobo proportional price +
 * never-at-a-loss guard are server-side), so displayed always
 * equals charged, to the kobo.
 */
export async function quoteSmm(serviceId: string, quantity: number, opts?: { adminPreview?: boolean }): Promise<{ priceKobo: number }> {
  const st = await smmStatus();
  // Admin preview (Boost still OFF for customers, e.g. right after a
  // provider sync forced Admin enable OFF) must still show the exact
  // price so the owner can verify pricing before switching Boost on.
  // Buying stays blocked in purchaseSmm until Boost is enabled.
  // Without this the price never loaded in preview (2026-12-19).
  if (!st.enabled && !opts?.adminPreview) throw new SmmError("Boost is not open yet.", 503);
  const svc = (await listSmmServices(true)).find((s) => s.providerServiceId === String(serviceId));
  if (!svc) throw new SmmError("That service is not available.");
  if (!smmServiceOrderable(svc)) throw new SmmError("That service is not available right now. Please choose another service — nothing was charged.");
  if (st.settings.platforms[svc.platform] === false) throw new SmmError("That platform is paused.");
  const qty = Math.floor(Number(quantity));
  if (!Number.isFinite(qty) || qty < svc.minQty || qty > svc.maxQty)
    throw new SmmError(`Quantity must be between ${svc.minQty.toLocaleString()} and ${svc.maxQty.toLocaleString()}.`);
  const priceKobo = smmPriceKobo(svc.rate, qty, st.settings);
  if (!priceKobo || !smmPricingSafe(st.settings)) throw new SmmError("Boost pricing is not safe yet. Please try again later.", 503);
  return { priceKobo };
}

export async function purchaseSmm(
  customer: { id?: string | null; email: string },
  input: { serviceId: string; link: string; quantity: number; idempotencyKey?: string; expectedPriceKobo?: number }
): Promise<SmmOrder> {
  const st = await smmStatus();
  if (!st.enabled) throw new SmmError("Boost is not open yet.", 503);
  const ownerId = walletOwnerId(customer as any);
  if (!ownerId) throw new SmmError("Sign in to buy Boost.", 401);
  const services = await listSmmServices(true);
  const svc = services.find((s) => s.providerServiceId === String(input.serviceId));
  if (!svc) throw new SmmError("That service is not available.");
  if (!smmServiceOrderable(svc)) throw new SmmError("That service is not available right now. Please choose another service — nothing was charged.");
  if (st.settings.platforms[svc.platform] === false) throw new SmmError("That platform is paused.");
  const qty = Math.floor(Number(input.quantity));
  if (!Number.isFinite(qty) || qty < svc.minQty || qty > svc.maxQty)
    throw new SmmError(`Quantity must be between ${svc.minQty.toLocaleString()} and ${svc.maxQty.toLocaleString()}.`);
  const link = await canonicaliseSmmLink(
    svc.platform,
    validateSmmLink(svc.platform, input.link, svc.name, svc.category),
    svc.name, svc.category
  );
  const amountKobo = smmPriceKobo(svc.rate, qty, st.settings);
  const costKobo = smmCostKobo(svc.rate, qty, st.settings.fxNgnPerUnit);
  if (!amountKobo || !smmPricingSafe(st.settings) || amountKobo <= costKobo)
    throw new SmmError("Boost pricing is not safe yet. Please try again later.", 503);
  // Quote = charge: if the price moved since the customer saw it,
  // stop before any debit and make them review the new price.
  if (input.expectedPriceKobo != null && Math.round(Number(input.expectedPriceKobo)) !== amountKobo)
    throw new SmmError(`The price changed to ${formatKobo(amountKobo)}. Review it and tap Pay again — nothing was charged.`, 409);

  const idem = String(input.idempotencyKey || "").slice(0, 80);
  if (idem && isSupabaseConfigured()) {
    const rows = await sbSelect("smm_orders", { select: "*", idempotency_key: `eq.${idem}`, limit: "1" }).catch(() => []);
    if (rows[0]) {
      const existing = ordRow(rows[0]);
      if (existing.userId !== ownerId) throw new SmmError("Duplicate order reference.", 409);
      // Payload-bound idempotency (Batch 1): the same key replayed
      // with a different service/link/quantity is a conflict, not
      // a silent return of an order the customer did not ask for.
      if (existing.providerServiceId !== svc.providerServiceId
          || existing.quantity !== qty || existing.link !== link)
        throw new SmmError("That order reference was already used for a different Boost order. Refresh and try again — nothing was charged.", 409);
      return existing;
    }
  }
  // Pre-debit provider-float check (Batch 1): never take wallet
  // money for an order the provider balance cannot cover. Float
  // short OR unverifiable = stop before any debit with the plain
  // busy message + instant fund-now alert (throttled). All 558
  // services stay ON; this only blocks orders float cannot fulfil.
  {
    const bal = await Promise.race([
      smmProviderBalance().catch(() => null),
      new Promise<null>((res) => setTimeout(() => res(null), 8000)),
    ]);
    const floatKobo = bal && Number.isFinite(Number(bal.balance))
      ? Math.floor(Number(bal.balance) * st.settings.fxNgnPerUnit * 100) : null;
    if (floatKobo === null || floatKobo < costKobo) {
      void alertProviderFloatLow({
        service: `${svc.name} ×${qty.toLocaleString()}`,
        provider: `${st.settings.providerHost || "SMM provider"} (Boost)`,
        amountNeededKobo: costKobo, customerEmail: customer.email,
        recipientMasked: maskSmmLink(link),
        rawReason: floatKobo === null
          ? "Provider balance could not be verified before debit"
          : `Provider float ${formatKobo(floatKobo)} below order cost`,
      });
      throw new SmmError("Service busy. Please try again shortly — nothing was charged.", 503);
    }
  }
  const reference = `smm_${Date.now()}-${randomHex(4)}`;
  let order: SmmOrder = {
    id: reference, reference, userId: ownerId, email: customer.email,
    providerServiceId: svc.providerServiceId, serviceName: svc.name, platform: svc.platform,
    link, quantity: qty, amountKobo, costKobo, refundedKobo: 0, status: "pending",
    providerOrderId: null, startCount: null, remains: qty, refillId: null,
    refillStatus: null, message: null, createdAt: new Date().toISOString(),
  };
  if (isSupabaseConfigured()) {
    const rows = await sbInsert("smm_orders", [{
      reference, idempotency_key: idem || null, user_id: ownerId, email: customer.email,
      provider_service_id: svc.providerServiceId, service_name: svc.name, platform: svc.platform,
      link, quantity: qty, amount_kobo: amountKobo, cost_kobo: costKobo, status: "pending", remains: qty,
    }]);
    order = ordRow(rows[0]);
  } else {
    order = await saveOrder(order);
  }
  // Debit first (idempotent by reference); insufficient = no provider call.
  try {
    await debitWallet({
      ownerId, email: customer.email, amountKobo, reference: `smm-debit:${reference}`,
      type: "payment", description: `Boost — ${svc.name} ×${qty.toLocaleString()}`,
    });
  } catch (e) {
    order.status = "failed";
    order.message = e instanceof InsufficientBalanceError ? "Insufficient wallet balance." : "Wallet debit failed.";
    await saveOrder(order).catch(() => order);
    throw e;
  }
  const r = await providerCall({ action: "add", service: svc.providerServiceId, link, quantity: String(qty) });
  if (r.ok && r.data?.order != null) {
    order.providerOrderId = String(r.data.order);
    order.status = "processing";
    order.message = "Order sent. Delivery has started or will start shortly.";
    return saveOrder(order);
  }
  if (r.unknown) {
    order.status = "pending_review";
    order.message = "Confirming your order. Please do not order again yet.";
    await saveOrder(order);
    await notifyAdminTelegramAlert({ title: "⚠️ Boost order needs review", lines: [`${svc.name} ×${qty}`, `Ref: ${reference}`, "Provider did not respond — check before refunding."] });
    return order;
  }
  order.status = "refunded";
  /* Raw provider error never reaches the customer. Float-out
     (said outright, or balance below cost on a generic error)
     reads as "Network busy" + instant fund-now alert to admin
     and support. */
  const rawError = r.error || "Provider could not accept this order.";
  let kind = classifyProviderFailure(rawError);
  if (kind === "generic" || kind === "unavailable") {
    const bal = await Promise.race([
      smmProviderBalance().catch(() => null),
      new Promise<null>((res) => setTimeout(() => res(null), 4000)),
    ]);
    if (bal && Number(bal.balance) * st.settings.fxNgnPerUnit * 100 < costKobo) kind = "float";
  }
  order.message = kind === "float" || kind === "unavailable"
    ? "Service busy. Please try again shortly. Refunded to wallet."
    : kind === "invalid-recipient" || kind === "wrong-network"
      ? "That link could not be verified. Check it and try again. Refunded to wallet."
      : "This order could not be completed. Refunded to wallet.";
  await refundShare(order, amountKobo, "provider rejected");
  await saveOrder(order);
  if (kind === "float") {
    void alertProviderFloatLow({
      service: `${svc.name} ×${qty.toLocaleString()}`, provider: `${st.settings.providerHost || "SMM provider"} (Boost)`,
      amountNeededKobo: costKobo, customerEmail: customer.email,
      recipientMasked: maskSmmLink(link), reference, rawReason: rawError,
    });
  }
  await notifyAdminTelegramAlert({ title: "🔴 Boost order failed + refunded", lines: [`${svc.name} ×${qty}`, `Ref: ${reference}`, rawError] });
  await evaluateSmmStability(svc.providerServiceId).catch(() => {});
  return order;
}


export interface ProviderCancelAttempt { form: string; ok: boolean; confirmed: boolean; error?: string }
const cancelConfirmed = (data: any): boolean => {
  const items = Array.isArray(data) ? data : [data];
  return items.some((x: any) => x && (x.cancel === 1 || x.cancel === true || x.cancel === "1"));
};
/**
 * Provider cancel with retries + attempt log. Docs: action=cancel,
 * orders=<id> (comma list), reply [{order,cancel:1}] or
 * [{order,cancel:{error}}]. We try the documented `orders` form
 * twice, then the singular `order` form some panels accept, and
 * only call it confirmed on an explicit cancel:1. Every attempt
 * is returned so force-refund/admin alerts carry the proof.
 */
async function providerCancel(providerOrderId: string): Promise<{ confirmed: boolean; attempts: ProviderCancelAttempt[]; lastError?: string }> {
  const attempts: ProviderCancelAttempt[] = [];
  const forms: Record<string, string>[] = [
    { action: "cancel", orders: providerOrderId },
    { action: "cancel", orders: providerOrderId },
    { action: "cancel", order: providerOrderId },
  ];
  for (let i = 0; i < forms.length; i++) {
    if (i > 0) await new Promise((res) => setTimeout(res, 800));
    const r = await providerCall(forms[i], 7000);
    const confirmed = r.ok && cancelConfirmed(r.data);
    attempts.push({
      form: "orders" in forms[i] ? "orders=" : "order=",
      ok: r.ok, confirmed,
      error: r.ok && !confirmed ? "no cancel:1 in reply" : r.error,
    });
    if (confirmed) break;
    // Definite rejection on documented form: one retry, then singular.
  }
  return { confirmed: attempts.some((a) => a.confirmed), attempts, lastError: attempts[attempts.length - 1]?.error };
}
const attemptLog = (a?: ProviderCancelAttempt[]) =>
  a?.length ? a.map((x, i) => `#${i + 1} ${x.form} ${x.confirmed ? "cancel:1" : x.error || "rejected"}`).join(" · ") : "none logged";

const orderAgeMs = (o: SmmOrder) => Date.now() - new Date(o.createdAt).getTime();
const remainsOf = (o: SmmOrder) => o.remains == null ? null : Math.max(0, Math.min(o.quantity, o.remains));
/** Provider count fields: missing/empty/non-numeric = UNKNOWN (null),
 * never 0. Number("") === 0 turned an absent remains into
 * "fully delivered". */
const parseProviderCount = (v: any): number | null => {
  if (v == null || (typeof v === "string" && v.trim() === "")) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
/** Refill only when the catalogue says refill AND the service is not
 * labelled NR / No Refill. */
export const smmRefillAvailable = (svc: SmmService | null | undefined): boolean =>
  Boolean(svc?.refill && !/(^|[\s|\[\(])nr([\s|\]\)]|$)|no[- ]?refill|non[- ]?refill/i.test(`${svc.name} ${svc.category}`));
/**
 * Force-refund the undelivered share and close the order locally.
 * Used when the provider confirms cancel but status lags, when a
 * customer-cancelled order shows no delivery after the timeout,
 * and by the admin force-cancel tool. Provider float was already
 * debited, so admin is alerted to claim it back from the provider.
 */
async function forceRefundUndelivered(order: SmmOrder, reason: string, opts?: { attempts?: ProviderCancelAttempt[]; providerStillProcessing?: boolean }): Promise<SmmOrder> {
  const remains = remainsOf(order) ?? order.quantity;
  await refundShare(order, Math.round((order.amountKobo * remains) / order.quantity), reason);
  order.status = order.refundedKobo >= order.amountKobo ? "refunded" : "cancelled";
  order.message = order.status === "refunded"
    ? "Cancelled. Refunded to wallet."
    : "Cancelled. Undelivered part refunded.";
  const saved = await saveOrder(order);
  await notifyAdminTelegramAlert({
    title: "🟠 Boost force-cancelled + refunded",
    lines: [`${order.serviceName} ×${order.quantity}`, `Ref: ${order.reference}`,
      `Provider #${order.providerOrderId ?? "—"} · remains ${remains}/${order.quantity}`,
      `Refunded ${formatKobo(order.refundedKobo)} to customer wallet. Provider balance was debited — claim it back from the provider. (${reason})`,
      `Provider cancel attempts: ${attemptLog(opts?.attempts)}`,
      ...(opts?.providerStillProcessing ? ["⚠️ Provider order may STILL be Processing — cancel it in the provider dashboard / claim float back."] : [])],
  }).catch(() => {});
  return saved;
}
async function refreshSmmOrderInternal(reference: string, ownerId?: string, timeoutMs = 8000): Promise<SmmOrder> {
  const order = await findOrder(reference);
  if (!order) throw new SmmError("Boost order not found.", 404);
  if (ownerId && order.userId !== ownerId) throw new SmmError("Boost order not found.", 404);
  if (["refunded", "failed"].includes(order.status)) return order;
  // A young "completed" order is re-checked: the old auto-complete
  // flipped orders to Completed on the placeholder
  // remains=0 before delivery started. Older completed orders and
  // provider-confirmed ones stay completed below.
  if (order.status === "completed" && orderAgeMs(order) >= SMM_COMPLETED_RECHECK_MS) return order;
  if (!order.providerOrderId) return order;
  const wasCancelling = order.status === "cancelling";
  const prevRemains = order.remains;
  const prevStart = order.startCount;
  const prevMessage = order.message ?? "";
  const r = await providerCall({ action: "status", order: order.providerOrderId }, timeoutMs);
  if (!r.ok || !r.data) {
    // Provider unreachable. A stored remains=0 only completes
    // locally once the order is old enough for it to be evidence,
    // never on a fresh placeholder.
    if (order.status !== "completed" && order.remains != null && order.remains <= 0
      && orderAgeMs(order) >= SMM_REMAINS_ZERO_MIN_AGE_MS) {
      order.status = "completed"; order.remains = 0; order.message = "Completed.";
      return saveOrder(order);
    }
    if (wasCancelling && orderAgeMs(order) >= SMM_CANCEL_FORCE_AFTER_MS && remainsOf(order) != null && order.providerOrderId) {
      const pc = await providerCancel(order.providerOrderId);
      return forceRefundUndelivered(order, "cancel timeout, provider unreachable", { attempts: pc.attempts, providerStillProcessing: !pc.confirmed });
    }
    return order; // unknown: keep state, retry later
  }
  const d = r.data;
  const status = String(d.status || "").toLowerCase();
  const providerRemains = parseProviderCount(d.remains);
  const providerStart = parseProviderCount(d.start_count);
  const age = orderAgeMs(order);
  // Evidence that remains=0 means delivered, not placeholder:
  // - a previously OBSERVED remains>0 (provider-reported, i.e. the
  //   order already polled to "In progress", or partial progress
  //   0<remains<qty) has now dropped to 0, or
  // - enough time has elapsed for instant delivery, or
  // - a real (non-zero) start count was already known a minute in.
  // The initial remains=quantity we set at purchase is NOT evidence.
  const observedProgress = prevRemains != null && prevRemains > 0
    && (prevRemains < order.quantity || prevMessage === "In progress." || wasCancelling);
  const remainsZeroCredible = providerRemains != null && providerRemains <= 0 && (
    age >= SMM_REMAINS_ZERO_MIN_AGE_MS || observedProgress
    || (prevStart != null && prevStart > 0 && age >= 60_000));
  const fullyDelivered = order.quantity > 0 && remainsZeroCredible
    && (status.includes("complete") || status.includes("progress")
      || status.includes("pending") || status.includes("processing")
      || status.includes("partial") || status.includes("cancel"));
  if (status.includes("complete") || fullyDelivered) {
    // Provider word Completed is trusted on its own; remains=0
    // only with the evidence above.
    if (providerStart != null) order.startCount = providerStart;
    order.status = "completed"; order.remains = 0;
    order.message = "Completed.";
  } else if (status.includes("partial")) {
    order.status = "partial";
    if (providerStart != null) order.startCount = providerStart;
    // Unknown remains on a partial: refund the full amount rather
    // than guessing delivered (old code used ?? 0 = refund nothing).
    const remains = providerRemains == null ? order.quantity
      : Math.max(0, Math.min(order.quantity, providerRemains));
    order.remains = remains;
    await refundShare(order, Math.round((order.amountKobo * remains) / order.quantity), "partial delivery");
    order.message = "Partially delivered. Undelivered part refunded.";
    await notifyAdminTelegramAlert({ title: "🟡 Boost partial + refund", lines: [`${order.serviceName}`, `Ref: ${order.reference}`, `Remains: ${providerRemains == null ? "unknown (full refund)" : remains}`] });
  } else if (status.includes("cancel")) {
    if (providerStart != null) order.startCount = providerStart;
    const remains = providerRemains == null ? order.quantity
      : Math.max(0, Math.min(order.quantity, providerRemains));
    order.remains = remains;
    await refundShare(order, Math.round((order.amountKobo * remains) / order.quantity), "cancelled");
    order.status = order.refundedKobo >= order.amountKobo ? "refunded" : "cancelled";
    order.message = "Cancelled. Undelivered part refunded.";
  } else if (status.includes("progress") || status.includes("pending") || status.includes("processing")) {
    if (providerRemains != null && providerRemains > 0) {
      // Real tracking: remains and start count (incl. a real 0) count.
      order.remains = Math.min(order.quantity, providerRemains);
      if (providerStart != null) order.startCount = providerStart;
    } else if (providerRemains != null && providerRemains <= 0) {
      // Placeholder remains=0, not yet credible: delivered is
      // UNKNOWN, not 100%. Keep a non-zero start count if given;
      // a 0 start here is the same placeholder, so stay unknown.
      order.remains = null;
      if (providerStart != null && providerStart > 0) order.startCount = providerStart;
    } else {
      // Provider sent no remains: unknown, never 0.
      order.remains = null;
      if (providerStart != null && providerStart > 0) order.startCount = providerStart;
    }
    if (wasCancelling) {
      if (age >= SMM_CANCEL_FORCE_AFTER_MS && order.providerOrderId) {
        const pc = await providerCancel(order.providerOrderId);
        const again = await providerCall({ action: "status", order: order.providerOrderId }, 4000);
        const st2 = String(again.data?.status || "").toLowerCase();
        const againRemains = parseProviderCount(again.data?.remains);
        if (st2.includes("cancel") && againRemains != null) order.remains = againRemains;
        return forceRefundUndelivered(order, pc.confirmed ? "provider confirmed cancel on retry" : "cancel timeout, no provider confirmation",
          { attempts: pc.attempts, providerStillProcessing: !pc.confirmed && !st2.includes("cancel") });
      }
      order.status = "cancelling";
      order.message = "Cancel requested — refunding any undelivered part.";
    } else {
      // Also reopens a young false-Completed order to Processing.
      order.status = "processing";
      order.message = "In progress.";
    }
  } else if (order.status === "completed") {
    return order; // unrecognised provider word: keep completed
  }
  return saveOrder(order);
}
/** Refresh + stability: a terminal or long-stuck outcome
 * re-scores its service immediately, so a weak service is
 * auto-switched off as soon as the pattern is clear. */
export async function refreshSmmOrder(reference: string, ownerId?: string, timeoutMs = 8000): Promise<SmmOrder> {
  const order = await refreshSmmOrderInternal(reference, ownerId, timeoutMs);
  if (["completed", "partial", "cancelled", "refunded", "failed"].includes(order.status) || smmOrderStuck(order))
    await evaluateSmmStability(order.providerServiceId).catch(() => {});
  return order;
}
export async function refillSmmOrder(reference: string, ownerId?: string): Promise<SmmOrder> {
  const order = await findOrder(reference);
  if (!order || (ownerId && order.userId !== ownerId)) throw new SmmError("Boost order not found.", 404);
  if (!order.providerOrderId) throw new SmmError("This order cannot be refilled yet.");
  const svc = await findSmmService(order.providerServiceId);
  if (!smmRefillAvailable(svc)) throw new SmmError("This service does not include refill.");
  const r = await providerCall({ action: "refill", order: order.providerOrderId }, 8000);
  if (!r.ok) throw new SmmError("Refill is not available for this order yet. Please try again later.", 502);
  const refillId = r.data?.refill ?? (Array.isArray(r.data) ? r.data[0]?.refill : null);
  order.refillId = refillId == null ? order.refillId : String(refillId);
  order.refillStatus = "requested";
  order.message = "Refill requested.";
  return saveOrder(order);
}
export async function cancelSmmOrder(reference: string, ownerId?: string): Promise<SmmOrder> {
  const order = await findOrder(reference);
  if (!order || (ownerId && order.userId !== ownerId)) throw new SmmError("Boost order not found.", 404);
  if (["cancelled", "refunded", "failed", "partial"].includes(order.status)) return order;
  if (order.status === "completed") {
    // Young completed may be a false auto-complete: re-check, and
    // only block cancel if the provider confirms completion.
    if (orderAgeMs(order) >= SMM_COMPLETED_RECHECK_MS) return order;
    const rechecked = await refreshSmmOrder(reference, ownerId, 4000).catch(() => order);
    if (rechecked.status === "completed") return rechecked;
    return cancelSmmOrder(reference, ownerId);
  }
  if (!order.providerOrderId) {
    // Never reached the provider: nothing to cancel there.
    if (order.status === "pending_review")
      throw new SmmError("This order is being confirmed. Please contact support to cancel it.", 409);
    return forceRefundUndelivered(order, "cancelled before provider");
  }
  // Do NOT hard-block on the catalogue cancel flag: many services
  // report cancel=false yet the provider still accepts, and a
  // stuck 0%-delivered order must never trap customer money.
  // Record the cancel intent first (status "cancelling") so the
  // poller can force-refund after the timeout even if the
  // provider rejects or ignores the cancel.
  order.status = "cancelling";
  order.message = "Cancel requested — refunding any undelivered part.";
  await saveOrder(order);
  const pc = await providerCancel(order.providerOrderId);
  const refreshed = await refreshSmmOrder(reference, ownerId, 4000);
  if (refreshed.status !== "cancelling") return refreshed;
  if (pc.confirmed) {
    // Provider confirmed cancel:1; only its status is lagging.
    return forceRefundUndelivered(refreshed, "provider confirmed cancel", { attempts: pc.attempts, providerStillProcessing: true });
  }
  const r = { ok: false, error: pc.lastError };
  // Provider rejected/ignored cancel (raw reason to admin only).
  await notifyAdminTelegramAlert({
    title: "🟠 Boost cancel not accepted by provider",
    lines: [`${order.serviceName} ×${order.quantity}`, `Ref: ${order.reference}`,
      `Provider #${order.providerOrderId}: ${r.error || "no response"}`,
      `Cancel attempts: ${attemptLog(pc.attempts)}`,
      "⚠️ Provider order may still be Processing — check provider dashboard.",
      orderAgeMs(order) >= SMM_CANCEL_FORCE_AFTER_MS
        ? "Past timeout — auto force-refund on next refresh."
        : "Auto force-refund of undelivered part after 20 minutes from ordering if still not delivered."],
  }).catch(() => {});
  if (orderAgeMs(refreshed) >= SMM_CANCEL_FORCE_AFTER_MS)
    return forceRefundUndelivered(refreshed, "cancel rejected by provider, past timeout", { attempts: pc.attempts, providerStillProcessing: true });
  refreshed.message = "Cancel requested. If delivery has not started within 20 minutes of ordering, the undelivered part refunds automatically.";
  return saveOrder(refreshed);
}
/**
 * Admin force cancel/refund: best-effort provider cancel + status
 * refresh, then refund the undelivered share and close locally
 * regardless of provider state. For stuck orders.
 */
export async function adminForceCancelSmmOrder(reference: string): Promise<SmmOrder> {
  const order = await findOrder(reference);
  if (!order) throw new SmmError("Boost order not found.", 404);
  if (["cancelled", "refunded", "failed"].includes(order.status)) return order;
  if (order.providerOrderId) {
    const pc = await providerCancel(order.providerOrderId);
    const refreshed = await refreshSmmOrder(reference, undefined, 4000).catch(() => order);
    if (["cancelled", "refunded", "failed", "completed", "partial"].includes(refreshed.status)) return refreshed;
    return forceRefundUndelivered(refreshed, "admin force cancel", { attempts: pc.attempts, providerStillProcessing: !pc.confirmed });
  }
  return forceRefundUndelivered(order, "admin force cancel");
}
/**
 * Only "Default" services order with link+quantity alone. Other
 * Perfect Panel types (Custom Comments, Mentions, Package,
 * Subscriptions…) need extra params our form does not collect —
 * sending link+quantity only leaves them pending at 0%. Keep them
 * out of the customer catalogue until those forms exist.
 */
export const smmServiceOrderable = (s: SmmService) =>
  !s.serviceType || s.serviceType.trim().toLowerCase() === "default";
export const publicSmmService = (s: SmmService, settings: SmmSettings) => ({
  id: s.providerServiceId, name: s.name, category: s.category, platform: s.platform,
  minQty: s.minQty, maxQty: s.maxQty, refill: smmRefillAvailable(s), cancel: s.cancel,
  pricePer1000Kobo: smmSellRatePer1000Kobo(s.rate, settings),
});
export const publicSmmOrder = (o: SmmOrder, refillAvailable = false) => ({
  reference: o.reference, serviceName: o.serviceName, platform: o.platform,
  link: o.link, quantity: o.quantity, amountKobo: o.amountKobo,
  refundedKobo: o.refundedKobo, status: o.status, remains: o.remains,
  startCount: o.startCount, refillStatus: o.refillStatus, refillAvailable,
  message: cleanCustomerMessage(o.status, o.message, "boost"),
  createdAt: o.createdAt,
});
/** Public orders with the real refill flag (catalogue refill AND not
 * NR-labelled), looked up once per distinct service. */
export async function publicSmmOrders(orders: SmmOrder[]) {
  const ids = [...new Set(orders.map((o) => o.providerServiceId))];
  const flags = new Map<string, boolean>();
  await Promise.all(ids.map(async (id) => {
    flags.set(id, smmRefillAvailable(await findSmmService(id).catch(() => null)));
  }));
  return orders.map((o) => publicSmmOrder(o, flags.get(o.providerServiceId) ?? false));
}
export const publicSmmOrderAsync = async (o: SmmOrder) => (await publicSmmOrders([o]))[0];
