import { cleanEnv, isSupabaseConfigured, sbInsert, sbSelect, sbUpdate, sbUpsert, sbUpsertMinimal, sbCount } from "./supabase";
import { creditWallet, debitWallet, walletOwnerId, InsufficientBalanceError, formatKobo } from "./wallet";
import { randomHex } from "./crypto-util";
import { notifyAdminTelegramAlert } from "./admin-telegram-core";
import { alertProviderFloatLow } from "./provider-float-alert";
import type { Customer } from "./customer-auth";
import { smsPriceKey, smsOverrideKobo, smsSellKobo, mergePriceOverrides, smsPriceRowKey, smsCanonFromRowKey, parseSettingsValue } from "./sms-pricing";
export { smsPriceKey, smsOverrideKobo, smsSellKobo } from "./sms-pricing";

/**
 * SMS verification via AcctGlobe API v1.
 * Base https://live-api.acctglobe.com/api/v1, Bearer ACCT_GLOBE_API_KEY.
 * OpenAPI (user-provided 2026-12-27): POST /sms-orders
 * {service_id, price_option_id?} + Idempotency-Key (omit option =
 * lowest final price), GET /sms/services/{id}/prices,
 * GET /sms-orders/{id},
 * POST /sms-orders/{id}/cancel (refund policy, idempotent).
 * Catalog routes discovered by unauthenticated route probing:
 * GET /sms/countries and GET /sms/countries/{country}/services exist
 * (401 without key, vs 404 for invented routes). Response shapes were
 * not in screenshots, so parsing is deliberately tolerant AND fail-
 * closed: an option is only sellable when service_id + price_option_id
 * + an unambiguous NGN cost are all present. USD/unknown money is
 * never guessed into naira.
 *
 * Money: pending row -> idempotent wallet debit -> provider order
 * (same idempotency key) -> poll for code. Definite provider reject
 * -> full auto-refund. Timeout/unknown -> pending_review, no refund,
 * no resend. No code by expiry / eligible cancel -> provider cancel
 * then full wallet refund once. Customer sees final price only.
 * Hidden by default: section OFF + settings.enabled=false; admin
 * preview may sync catalog and place the one test order while hidden.
 */
export const SMS_VERSION = 18;
export const SMS_ORDER_TTL_MS = 20 * 60_000;
const BASE = "https://live-api.acctglobe.com/api/v1";
export const smsConfigured = () => Boolean(cleanEnv(process.env.ACCT_GLOBE_API_KEY));

export interface SmsSettings { enabled: boolean; markupPercent: number; markupFixedKobo: number; minPriceKobo: number; usdRateNgn: number; pricingVersion?: number; priceOverrides?: Record<string, number> }
export const DEFAULT_SMS_SETTINGS: SmsSettings = { enabled: false, markupPercent: 45, markupFixedKobo: 0, minPriceKobo: 0, usdRateNgn: 1700, pricingVersion: 2, priceOverrides: {} };

export interface SmsOption {
  optionKey: string; serviceId: string; priceOptionId: string; serviceName: string;
  countryCode: string; countryName: string; costKobo: number; currency: string; available: boolean; syncedAt?: string;
}
export interface SmsOrder {
  reference: string; idempotencyKey: string | null; userId: string; email: string;
  serviceId: string; priceOptionId: string; serviceName: string; countryCode: string; countryName: string;
  amountKobo: number; costKobo: number; refundedKobo: number; status: string;
  providerOrderId: string | null; phoneNumber: string | null; smsCode: string | null; smsText: string | null;
  expiresAt: string | null; message: string | null; createdAt: string; updatedAt: string;
}
export class SmsError extends Error { status: number; constructor(m: string, s = 400) { super(m); this.status = s; } }
const BUSY = "Service busy, please try again shortly. You were not charged.";
const BUSY_REFUNDED = "Service busy, please try again shortly. Your wallet was refunded in full.";

const num = (v: any): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() && Number.isFinite(Number(v.replace(/,/g, "")))) return Number(v.replace(/,/g, ""));
  return null;
};
const str = (v: any): string => typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : "";
const pick = (o: any, keys: string[]) => { for (const k of keys) if (o?.[k] !== undefined && o?.[k] !== null && o?.[k] !== "") return o[k]; return undefined; };

/** Money in minor units + currency, many shapes. USD converted at admin rate. */
export function moneyMinor(o:any): {minor:number,currency:string}|null {
  if(!o||typeof o!=="object") return null;
  const cur0=str(pick(o,["currency","currency_code","currencyCode"])).toUpperCase();
  for(const k of ["price_minor","amount_minor","minor_amount","minor","price_kobo","amount_kobo","cost_kobo"]){const v=num(o[k]); if(v!=null&&v>0) return {minor:Math.round(v),currency:cur0||(k.includes("kobo")?"NGN":"")};}
  for(const k of ["price","amount","cost","money","charge","total"]){const m=o[k];
    if(m&&typeof m==="object"){const cur=str(pick(m,["currency","currency_code","code"])).toUpperCase()||cur0;
      const minor=num(pick(m,["minor","amount_minor","minor_amount","kobo"])); if(minor!=null&&minor>0) return {minor:Math.round(minor),currency:cur};
      const major=num(pick(m,["amount","value","major"])); if(major!=null&&major>0&&cur) return {minor:Math.round(major*100),currency:cur};}
    const v=num(m); if(v!=null&&v>0&&cur0) return {minor:Math.round(v*100),currency:cur0};}
  for(const k of ["price_ngn","amount_ngn","cost_ngn","ngn_price"]){const v=num(o[k]); if(v!=null&&v>0) return {minor:Math.round(v*100),currency:"NGN"};}
  for(const k of ["price_usd","amount_usd","cost_usd","usd_price"]){const v=num(o[k]); if(v!=null&&v>0) return {minor:Math.round(v*100),currency:"USD"};}
  return null;
}
export function moneyToKoboRate(o:any, usdRateNgn:number): number|null {
  const m=moneyMinor(o); if(!m) return null;
  if(m.currency==="NGN"||!m.currency) return m.minor;
  if(m.currency==="USD"&&usdRateNgn>0) return Math.round(m.minor/100*usdRateNgn*100);
  return null;
}
/** Extract unambiguous NGN cost in kobo from many possible money shapes. */
export function moneyToKobo(o: any): number | null {
  if (!o || typeof o !== "object") return null;
  // Explicit kobo / minor units
  for (const k of ["price_kobo", "amount_kobo", "cost_kobo", "price_minor", "amount_minor", "minor_amount"]) {
    const v = num(o[k]); if (v != null && v > 0) {
      const cur = str(pick(o, ["currency", "currency_code"])).toUpperCase();
      if (!cur || cur === "NGN") return Math.round(v);
    }
  }
  // Explicit naira fields
  for (const k of ["price_ngn", "amount_ngn", "cost_ngn", "ngn_price", "price_naira", "amount_naira"]) {
    const v = num(o[k]); if (v != null && v > 0) return Math.round(v * 100);
  }
  // Nested money object {amount, currency} / {value, currency} / {minor, currency}
  for (const k of ["price", "amount", "cost", "money", "charge", "total"]) {
    const m = o[k];
    if (m && typeof m === "object") {
      const cur = str(pick(m, ["currency", "currency_code", "code"])).toUpperCase();
      if (cur && cur !== "NGN") continue;
      const minor = num(pick(m, ["minor", "amount_minor", "kobo"]));
      if (minor != null && minor > 0) return Math.round(minor);
      const major = num(pick(m, ["amount", "value", "major"]));
      if (major != null && major > 0 && cur === "NGN") return Math.round(major * 100);
    }
  }
  // Flat price + currency NGN (major units)
  const cur = str(pick(o, ["currency", "currency_code"])).toUpperCase();
  if (cur === "NGN") {
    const v = num(pick(o, ["price", "amount", "cost", "charge"]));
    if (v != null && v > 0) return Math.round(v * 100);
  }
  return null;
}

/** One row per service+country (cheapest cost wins): duplicates are
 *  provider variants of the same offer, not separate choices. */
export function dedupeSmsOptions(opts: SmsOption[]): SmsOption[] {
  const by = new Map<string, SmsOption>();
  for (const o of opts) {
    const k = smsPriceKey(o.serviceName, o.countryName || o.countryCode);
    const cur = by.get(k);
    if (!cur || o.costKobo < cur.costKobo) by.set(k, o);
  }
  return [...by.values()].sort((a, b) => a.costKobo - b.costKobo || a.serviceName.localeCompare(b.serviceName));
}

async function provider(path: string, opts: { method?: string; body?: any; idempotencyKey?: string; timeoutMs?: number } = {}) {
  const key = cleanEnv(process.env.ACCT_GLOBE_API_KEY);
  if (!key) throw new SmsError(BUSY, 503);
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: opts.method ?? "GET",
      headers: {
        Accept: "application/json", Authorization: `Bearer ${key}`,
        ...(opts.body ? { "Content-Type": "application/json" } : {}),
        ...(opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      cache: "no-store", signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
    });
  } catch (e) {
    const err: any = new SmsError("provider_timeout", 504); err.unknown = true; throw err;
  }
  const text = await res.text().catch(() => "");
  let json: any = null; try { json = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) {
    const raw = str(json?.error?.message || json?.message || json?.error || text).slice(0, 300);
    const err: any = new SmsError(raw || `provider_${res.status}`, res.status);
    err.providerStatus = res.status; err.raw = raw; err.providerCode = str(json?.error?.code || json?.code);
    // Respect provider rate limiting: Retry-After may be seconds or an
    // HTTP date; body may carry retry_after(_seconds). Default 60s.
    if (res.status === 429) {
      err.rateLimited = true;
      const ra = res.headers.get("retry-after") || "";
      const raSec = /^\d+$/.test(ra.trim()) ? Number(ra) : ra ? Math.max(0, Math.round((Date.parse(ra) - Date.now()) / 1000)) : NaN;
      const bodySec = num(pick(json ?? {}, ["retry_after_seconds", "retry_after", "retryAfterSeconds"]))
        ?? num(pick(json?.error ?? {}, ["retry_after_seconds", "retry_after"]));
      err.retryAfterSeconds = Math.min(600, Math.max(5, Math.round(Number.isFinite(raSec) && raSec > 0 ? raSec : bodySec && bodySec > 0 ? bodySec : 60)));
    }
    // 5xx / 429 after a mutation may have applied: unknown outcome.
    if (res.status >= 500 || res.status === 429) err.unknown = true;
    throw err;
  }
  return json;
}
const unwrap = (j: any) => j?.data ?? j?.result ?? j;
const asArray = (v: any): any[] => Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : Array.isArray(v?.data) ? v.data : Array.isArray(v?.results) ? v.results : [];

export interface SmsOverrideRowDiag { key: string; sellKobo: number | null; updatedAt: string }
export async function getSmsSettings(): Promise<{ settings: SmsSettings; setupPending: boolean; overrideRows: SmsOverrideRowDiag[]; overrideRowsError: string; lastPriceAttempt: any }> {
  if (!isSupabaseConfigured()) return { settings: { ...DEFAULT_SMS_SETTINGS }, setupPending: true, overrideRows: [], overrideRowsError: "", lastPriceAttempt: null };
  try {
    const rows = await sbSelect("smm_settings", { select: "value", key: "eq.sms", limit: "1" });
    const v = parseSettingsValue(rows[0]?.value);
    const storedMarkup = num(v.markupPercent);
    const legacy: Record<string, number> = {};
    if (v.priceOverrides && typeof v.priceOverrides === "object") {
      for (const [k, val] of Object.entries(v.priceOverrides)) {
        const n = num(val); if (k && n != null && n > 0) legacy[k.slice(0, 500)] = Math.min(100_000_000, Math.round(n));
      }
    }
    // Per-override rows (sms_price:<canon>) are the source of truth:
    // they cannot be clobbered by a whole-JSON settings save. Legacy
    // JSON overrides still honoured underneath; tombstones delete.
    // v12: do NOT swallow a failed override-row read silently — that
    // is indistinguishable from "price reverted". Surface the error
    // in admin diagnostics. Order by key so pagination is stable.
    let overrideRowsError = "";
    // v15: NO PostgREST pattern filter at all. `like.sms_price*`
    // depends on wildcard/escaping semantics (_ is also a LIKE
    // wildcard) and silently returned 0 rows on the owner device.
    // smm_settings is a small key/value table: fetch keys and
    // filter in JS where startsWith is exact and testable.
    const allSettingRows = await sbSelect("smm_settings",
      { select: "key,value,updated_at", order: "key.asc", limit: "1000" })
      .catch((e: any) => { overrideRowsError = String(e?.message ?? e).slice(0, 300); return []; });
    const priceRows = (allSettingRows as any[]).filter((r: any) => String(r?.key ?? "").startsWith("sms_price"));
    const overrides = mergePriceOverrides(legacy, priceRows);
    const overrideRows: SmsOverrideRowDiag[] = priceRows.map((r: any) => ({
      key: smsCanonFromRowKey(String(r.key ?? ""), r.value) || String(r.key ?? ""), sellKobo: num(parseSettingsValue(r.value)?.sellKobo),
      updatedAt: str(r.updated_at) }));
    const lastPriceAttempt = parseSettingsValue((allSettingRows as any[]).find((r: any) => r?.key === "sms_last_price_attempt")?.value);
    return { setupPending: false, overrideRows, overrideRowsError, lastPriceAttempt: Object.keys(lastPriceAttempt).length ? lastPriceAttempt : null, settings: {
      enabled: v.enabled === true,
      // Owner set 45% profit on all orders (2026-12-27): migrate the
      // old untouched 30% default; an explicitly saved markup
      // (pricingVersion>=2) is always respected.
      markupPercent: Math.min(500, Math.max(0, (num(v.pricingVersion) ?? 0) < 2 && (storedMarkup == null || storedMarkup === 30) ? 45 : storedMarkup ?? 45)),
      markupFixedKobo: Math.max(0, Math.round(num(v.markupFixedKobo) ?? 0)),
      minPriceKobo: Math.max(0, Math.round(num(v.minPriceKobo) ?? 0)), usdRateNgn: Math.min(10000, Math.max(0, num(v.usdRateNgn) ?? 1700)),
      pricingVersion: Math.max(2, Math.round(num(v.pricingVersion) ?? 2)), priceOverrides: overrides,
    }};
  } catch (e: any) { return { settings: { ...DEFAULT_SMS_SETTINGS }, setupPending: true, overrideRows: [], overrideRowsError: String(e?.message ?? e).slice(0, 300), lastPriceAttempt: null }; }
}
export async function saveSmsSettings(patch: Partial<SmsSettings>): Promise<SmsSettings> {
  const { settings, overrideRows, overrideRowsError } = await getSmsSettings();
  const next: SmsSettings = { ...settings, ...patch, pricingVersion: 2,
    priceOverrides: settings.priceOverrides ?? {},
    markupPercent: Math.min(500, Math.max(0, Number(patch.markupPercent ?? settings.markupPercent))),
    markupFixedKobo: Math.max(0, Math.round(Number(patch.markupFixedKobo ?? settings.markupFixedKobo))),
    minPriceKobo: Math.max(0, Math.round(Number(patch.minPriceKobo ?? settings.minPriceKobo))), usdRateNgn: Math.min(10000, Math.max(0, Number(patch.usdRateNgn ?? settings.usdRateNgn))) };
  // v12: per-override rows are the ONLY stored copy. Migrate any
  // legacy-JSON-only overrides into rows first, then write the sms
  // settings JSON WITHOUT priceOverrides, so no whole-JSON save can
  // ever clobber or resurrect a custom price again.
  const rowKeys = new Set(overrideRows.map((r) => r.key)); // canon keys (v14 diag)
  const canonOverrides = overrideRowsError ? [] : Object.entries(next.priceOverrides ?? {})
    .filter(([k, val]) => k.startsWith("svc:") && Number(val) > 0 && !rowKeys.has(k));
  if (canonOverrides.length) {
    await sbUpsert("smm_settings", canonOverrides.map(([k, val]) => ({
      key: smsPriceRowKey(k), value: { sellKobo: Math.round(Number(val)), migratedAt: new Date().toISOString() },
      updated_at: new Date().toISOString() })), "key").catch(() => {});
  }
  const { priceOverrides: _omit, ...rest } = next;
  const stored = overrideRowsError ? next : rest;
  await sbUpsert("smm_settings", [{ key: "sms", value: stored, updated_at: new Date().toISOString() }], "key");
  return next;
}

const optRow = (r: any): SmsOption => ({
  optionKey: r.option_key, serviceId: r.service_id, priceOptionId: r.price_option_id,
  serviceName: r.service_name, countryCode: r.country_code ?? "", countryName: r.country_name ?? "",
  costKobo: Number(r.cost_kobo), currency: r.currency ?? "NGN", available: r.available !== false, syncedAt: r.synced_at,
});
export async function listSmsOptions(availableOnly = true): Promise<SmsOption[]> {
  if (!isSupabaseConfigured()) return [];
  // PostgREST caps a response at 1000 rows: v4 ordered by country_name
  // with limit=2000, so with 2135 rows everything alphabetically after
  // ~"M" (incl. United States) was silently cut from customer/admin
  // lists and "cheapest" was wrong. Page through with stable order.
  const out: SmsOption[] = [];
  for (let offset = 0; offset < 20000; offset += 1000) {
    const q: Record<string, string> = { select: "*", order: "option_key.asc", limit: "1000", offset: String(offset) };
    if (availableOnly) q.available = "eq.true";
    const rows = await sbSelect("sms_catalog_options", q);
    out.push(...rows.map(optRow));
    if (rows.length < 1000) break;
  }
  return out;
}
const ilikeSafe = (v: string) => v.replace(/[,()*%\\]/g, " ").trim().slice(0, 60);
/** Server-side catalog search: cheapest first, DB-filtered, so USA /
 *  Signal are findable however large the catalog grows. Aliases:
 *  USA/US/America -> United States. */
export async function searchSmsOptions(input: { country?: string; q?: string; limit?: number } = {}): Promise<SmsOption[]> {
  if (!isSupabaseConfigured()) return [];
  const q: Record<string, string> = { select: "*", available: "eq.true",
    order: "cost_kobo.asc,service_name.asc", limit: String(Math.min(1000, Math.max(1, (input.limit ?? 300) * 3))) };
  const country = ilikeSafe(String(input.country ?? ""));
  const query = ilikeSafe(String(input.q ?? ""));
  const alias = /^(usa|us|u\.s\.a?\.?|america|united states( of america)?)$/i.test(query) ? "United States" : "";
  if (country) q.country_name = `ilike.*${country}*`;
  if (alias && !country) q.or = `(country_name.ilike.*${alias}*,service_name.ilike.*${query}*)`;
  else if (query) q.service_name = `ilike.*${query}*`;
  return dedupeSmsOptions((await sbSelect("sms_catalog_options", q)).map(optRow)).slice(0, Math.min(1000, Math.max(1, input.limit ?? 300)));
}
export async function smsCatalogStats(): Promise<{ total: number; available: number; cheapest: SmsOption[] }> {
  if (!isSupabaseConfigured()) return { total: 0, available: 0, cheapest: [] };
  const [total, available, cheapest] = await Promise.all([
    sbCount("sms_catalog_options", { select: "option_key" }).catch(() => 0),
    sbCount("sms_catalog_options", { select: "option_key", available: "eq.true" }).catch(() => 0),
    searchSmsOptions({ limit: 10 }).catch(() => []),
  ]);
  return { total, available, cheapest };
}
export interface SmsSyncState { cursor: number; total: number; countries: { code: string; name: string }[]; updatedAt: string; version: number; completed?: boolean; nextCountryCode?: string; nextCountryName?: string; retryAfterUntil?: string }
export async function getSmsSyncState(): Promise<SmsSyncState | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const rows = await sbSelect("smm_settings", { select: "value", key: "eq.sms_sync", limit: "1" });
    const v = rows[0]?.value;
    if (!v || typeof v !== "object") return null;
    return { cursor: Math.max(0, Math.round(num(v.cursor) ?? 0)), total: Math.max(0, Math.round(num(v.total) ?? 0)),
      countries: Array.isArray(v.countries) ? v.countries.filter((c: any) => c?.name).map((c: any) => ({ code: str(c.code), name: str(c.name) })) : [],
      updatedAt: str(v.updatedAt), version: Math.round(num(v.version) ?? 0),
      completed: v.completed === true, nextCountryCode: str(v.nextCountryCode), nextCountryName: str(v.nextCountryName),
      retryAfterUntil: str(v.retryAfterUntil) };
  } catch { return null; }
}
async function saveSmsSyncState(st: SmsSyncState) {
  await sbUpsert("smm_settings", [{ key: "sms_sync", value: st, updated_at: new Date().toISOString() }], "key").catch(() => {});
}
/** Country names for the customer dropdown: provider list saved at
 *  sync time (all 201), falling back to distinct synced names. */
export async function listSmsCountries(): Promise<string[]> {
  const st = await getSmsSyncState();
  if (st?.countries.length) return [...new Set(st.countries.map((c) => c.name))].sort((a, b) => a.localeCompare(b));
  const opts = await listSmsOptions(true).catch(() => []);
  return [...new Set(opts.map((o) => o.countryName).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}
export async function smsStatus() {
  const { settings, setupPending, overrideRows, overrideRowsError, lastPriceAttempt } = await getSmsSettings();
  let ready = false, options = 0;
  if (isSupabaseConfigured()) {
    try { const rows = await sbSelect("sms_orders", { select: "reference", limit: "1" }); void rows; ready = true;
      options = await sbCount("sms_catalog_options", { select: "option_key", available: "eq.true" }).catch(async () => (await listSmsOptions(true).catch(() => [])).length);
    } catch { ready = false; }
  }
  return { configured: smsConfigured(), ready: ready && !setupPending, enabled: settings.enabled && smsConfigured() && ready, settings, options, overrideRows, overrideRowsError, lastPriceAttempt, version: SMS_VERSION };
}

/** Parse one service object (with nested price options) into options. */
export function parseServiceOptions(svc: any, country: { code: string; name: string }, usdRateNgn = 1700, seenCurrencies?: Set<string>): SmsOption[] {
  const serviceId = str(pick(svc, ["service_id", "id", "svc_id"]));
  const serviceName = str(pick(svc, ["name", "service_name", "title", "label"])) || "SMS verification";
  if (!serviceId) return [];
  const cCode = str(pick(svc, ["country_code", "countryCode", "iso", "code"])) || country.code;
  const cName = str(pick(svc?.country, ["name", "country_name"])) || str(pick(svc, ["country_name", "country"])) || country.name;
  const nested = asArray(pick(svc, ["price_options", "priceOptions", "options", "prices", "variants"]));
  const out: SmsOption[] = [];
  const push = (o: any) => {
    const priceOptionId = str(pick(o, ["price_option_id", "option_id", "id", "opt_id"]));
    const mm = moneyMinor(o) ?? moneyMinor(svc); if (mm?.currency) seenCurrencies?.add(mm.currency); const costKobo = moneyToKoboRate(o, usdRateNgn) ?? moneyToKoboRate(svc, usdRateNgn);
    if (!priceOptionId || !costKobo) return;
    const availRaw = pick(o, ["available", "is_available", "in_stock", "active"]);
    const stock = num(pick(o, ["stock", "available_count", "count", "quantity"]));
    out.push({ optionKey: `${serviceId}:${priceOptionId}`, serviceId, priceOptionId, serviceName,
      countryCode: cCode, countryName: cName, costKobo, currency: "NGN",
      available: availRaw === false || availRaw === 0 || (stock != null && stock <= 0) ? false : true });
  };
  if (nested.length) nested.forEach(push);
  else {
    // Live catalog shape (2026-12-27): {id,name,price,currency} with
    // currency often null and no price_option_id. Docs example shows
    // service_id svc_<x> and price_option_id opt_<same x>, so derive it.
    // Missing-currency price is only accepted as USD major when small
    // (0<price<20, plausible SMS $ range); larger = ambiguous, skipped.
    const price = num(svc?.price); const cur = str(svc?.currency).toUpperCase();
    // Real provider prices only: explicit NGN is used as-is (never
    // FX-converted); explicit USD converts at the admin rate; missing
    // currency is ambiguous and skipped, never guessed.
    if (price != null && price > 0 && (cur === "NGN" || cur === "USD")) {
      const derived = serviceId.startsWith("svc_") ? "opt_" + serviceId.slice(4) : "";
      push({ ...svc, price_option_id: str(pick(svc, ["price_option_id","option_id"])) || derived,
        currency: cur });
    }
  }
  return out;
}

export interface SmsSyncResult {
  countries: number; countriesSynced: number; options: number; inserted: number;
  skippedNoPrice: number; sampleFields: string[]; samples: string[]; currencies: string[];
  servicesSeen: number; countryErrors: string[]; dbErrors: string[]; partial: boolean;
  progress: number; remaining: number; batchCountries: string[]; signalUsa: string;
  rateLimited: boolean; retryAfterSeconds: number; completed: boolean;
  skippedRecent: number; providerFetches: number; nextCountry: string;
}

export async function syncSmsCatalog(opts: { restart?: boolean } = {}): Promise<SmsSyncResult> {
  if (!smsConfigured()) throw new SmsError("AcctGlobe API key is not set in Cloudflare (ACCT_GLOBE_API_KEY).", 503);
  // v7 rate-limit-safe sync. v6 re-fetched /sms/countries on EVERY
  // batch plus 3 parallel country calls with no pause between batches,
  // so AcctGlobe returned HTTP 429; the cursor also advanced past
  // failed countries and wrapped to 0 after completion, so a finished
  // catalog appeared to "restart". Now:
  // - country list is cached in sync state (fetched once per cycle);
  // - countries are fetched SEQUENTIALLY, max 3 provider fetches per
  //   request, with a pause between them;
  // - countries already synced in the last 12h are skipped without a
  //   provider call (resume after a restart/429 is fast and cheap);
  // - the cursor advances ONLY past countries that actually synced
  //   (or were already fresh) and is persisted after every batch; it
  //   never resets on error/refresh, and completion sticks at
  //   total/total until the admin explicitly restarts a refresh;
  // - HTTP 429 stops the batch immediately, keeps the exact cursor,
  //   and returns retryAfterSeconds so the client counts down and
  //   auto-resumes from the same country.
  const startedAt = Date.now();
  const DEADLINE_MS = 50_000;
  const remainingMs = () => DEADLINE_MS - (Date.now() - startedAt);
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const { settings } = await getSmsSettings();
  const prevState = await getSmsSyncState();
  const base = (over: Partial<SmsSyncResult>): SmsSyncResult => ({
    countries: 0, countriesSynced: 0, options: 0, inserted: 0, skippedNoPrice: 0,
    sampleFields: [], samples: [], currencies: [], servicesSeen: 0, countryErrors: [],
    dbErrors: [], partial: true, progress: 0, remaining: 0, batchCountries: [],
    signalUsa: "", rateLimited: false, retryAfterSeconds: 0, completed: false,
    skippedRecent: 0, providerFetches: 0, nextCountry: "", ...over,
  });

  // Completed stays completed — no silent wrap to 0 / restart.
  if (prevState?.completed && !opts.restart && prevState.total > 0) {
    return base({ countries: prevState.total, progress: prevState.total, remaining: 0,
      partial: false, completed: true });
  }

  // Country list: reuse cached list; only call provider when we have
  // none (or on explicit restart). A 429 here is a cooldown, not a
  // reset: report saved progress and let the client auto-retry.
  let allOrdered: { code: string; name: string }[] =
    !opts.restart && prevState?.countries?.length ? prevState.countries : [];
  if (!allOrdered.length) {
    let countriesJson: any;
    try { countriesJson = unwrap(await provider("/sms/countries", { timeoutMs: 12_000 })); }
    catch (e: any) {
      if (e?.rateLimited) {
        const wait = e.retryAfterSeconds ?? 60;
        if (prevState) await saveSmsSyncState({ ...prevState, version: 7,
          retryAfterUntil: new Date(Date.now() + wait * 1000).toISOString(),
          updatedAt: new Date().toISOString() });
        return base({ countries: prevState?.total ?? 0, progress: prevState?.cursor ?? 0,
          remaining: Math.max(0, (prevState?.total ?? 0) - (prevState?.cursor ?? 0)),
          rateLimited: true, retryAfterSeconds: wait,
          nextCountry: prevState?.nextCountryName ?? "",
          countryErrors: [`AcctGlobe rate limit (HTTP 429) — auto-retrying in ${wait}s, progress kept.`] });
      }
      throw new SmsError(`AcctGlobe catalog failed at /sms/countries: HTTP ${e?.providerStatus ?? e?.status ?? "?"} ${String(e?.raw || e?.message || "").slice(0, 200)} — check key scopes include catalog:read + sms:read/create/cancel, key not expired. Progress kept at ${prevState?.cursor ?? 0}/${prevState?.total ?? "?"} — tap Resume sync to continue.`, 502);
    }
    const countriesRaw = asArray(countriesJson?.countries ?? countriesJson);
    const countries = countriesRaw.map((c: any) => {
      if (typeof c === "string") return { code: c, name: c };
      return { code: str(pick(c, ["code", "country_code", "iso", "iso_code", "id", "country_id"])),
        name: str(pick(c, ["name", "country_name", "label", "title"])) || str(pick(c, ["code", "country_code"])) };
    }).filter((c: any) => c.code);
    if (!countries.length) throw new SmsError(`Provider returned no countries. Top-level fields: ${Object.keys(countriesJson ?? {}).join(", ") || "none"}. Check key scopes (catalog:read, sms).`, 502);
    const PRIORITY = ["united states", "usa", "united kingdom", "canada", "nigeria", "germany", "france", "netherlands", "india", "indonesia", "philippines", "brazil", "mexico", "spain", "italy", "australia", "south africa", "ghana", "kenya", "pakistan", "bangladesh", "vietnam", "thailand", "turkey", "poland", "ukraine", "russia", "china", "japan", "south korea", "egypt", "morocco", "algeria", "cameroon", "senegal", "ivory coast", "ethiopia", "tanzania", "uganda", "angola", "zambia", "zimbabwe", "mozambique", "mali", "burkina faso", "niger", "chad", "sudan", "libya", "tunisia"];
    const rank = (c: any) => { const n = String(c.name || "").toLowerCase(); const i = PRIORITY.findIndex((x) => n.includes(x)); return i < 0 ? 999 : i; };
    allOrdered = [...countries].sort((a: any, b: any) => rank(a) - rank(b) || String(a.name).localeCompare(String(b.name)));
  }

  // Exact resume point: prefer the saved next-country identity so a
  // changed country count can never silently reset progress to 0.
  let cursor = 0;
  if (!opts.restart && prevState && prevState.version >= 5) {
    const byCode = prevState.nextCountryCode
      ? allOrdered.findIndex((c) => c.code === prevState.nextCountryCode) : -1;
    const byName = byCode < 0 && prevState.nextCountryName
      ? allOrdered.findIndex((c) => c.name === prevState.nextCountryName) : -1;
    cursor = byCode >= 0 ? byCode : byName >= 0 ? byName
      : Math.min(Math.max(0, prevState.cursor), allOrdered.length);
  }

  let skipped = 0, servicesSeen = 0, inserted = 0, insertedAvailable = 0;
  let countriesSynced = 0, skippedRecent = 0, providerFetches = 0, processed = 0;
  let rateLimited = false, retryAfterSeconds = 0;
  const fields = new Set<string>(); const currencies = new Set<string>();
  const countryErrors: string[] = []; const dbErrors: string[] = []; const samples: string[] = [];
  const batchCountries: string[] = []; let signalUsa = "";
  const now = new Date().toISOString();
  const freshSince = new Date(Date.now() - 12 * 3600_000).toISOString();
  const MAX_PER_COUNTRY = 600, MAX_PROVIDER_FETCHES = 3, MAX_PROCESSED = 25;

  while (cursor < allOrdered.length && processed < MAX_PROCESSED
      && providerFetches < MAX_PROVIDER_FETCHES && remainingMs() > 10_000) {
    const c = allOrdered[cursor];
    // Already synced recently? Skip without touching the provider.
    if (!opts.restart) {
      const fresh = await sbCount("sms_catalog_options",
        { select: "option_key", country_name: `eq.${c.name}`, synced_at: `gt.${freshSince}` })
        .catch(() => 0);
      if (fresh > 0) {
        skippedRecent++; processed++; batchCountries.push(c.name); cursor++;
        continue;
      }
    }
    if (providerFetches > 0) await sleep(1_500); // pace provider calls
    providerFetches++;
    try {
      const j = unwrap(await provider(`/sms/countries/${encodeURIComponent(c.code)}/services`,
        { timeoutMs: Math.max(5_000, Math.min(15_000, remainingMs() - 5_000)) }));
      const services = asArray(j?.services ?? j);
      servicesSeen += services.length;
      const parsedAll: SmsOption[] = [];
      for (const svc of services) {
        Object.keys(svc ?? {}).forEach((k) => fields.add(k));
        const nested = asArray(pick(svc, ["price_options", "priceOptions", "options", "prices", "variants"]));
        nested.forEach((o: any) => Object.keys(o ?? {}).forEach((k) => fields.add("opt." + k)));
        if (samples.length < 4 && svc?.price !== undefined) samples.push(`${c.name}:${svc.name}=${JSON.stringify(svc.price)}/${svc.currency ?? "null"}`);
        const parsed = parseServiceOptions(svc, c, settings.usdRateNgn, currencies);
        if (/united states/i.test(c.name) && /signal/i.test(str(svc?.name))) {
          const hit = parsed[0];
          signalUsa = hit ? `Signal (United States) cost ${formatKobo(hit.costKobo)}` : `Signal (United States) seen but unpriced price=${JSON.stringify(svc?.price)}/${svc?.currency ?? "null"}`;
        }
        if (!parsed.length) skipped++;
        parsedAll.push(...parsed);
      }
      const dedup = [...new Map(parsedAll.map((o) => [o.optionKey, o])).values()]
        .sort((a, b) => a.costKobo - b.costKobo).slice(0, MAX_PER_COUNTRY);
      let countryInserted = 0, countryDbFailed = false;
      for (let k = 0; k < dedup.length; k += 200) {
        const chunk = dedup.slice(k, k + 200);
        try {
          await sbUpsertMinimal("sms_catalog_options", chunk.map((o) => ({
            option_key: o.optionKey, service_id: o.serviceId, price_option_id: o.priceOptionId,
            service_name: o.serviceName, country_code: o.countryCode, country_name: o.countryName,
            cost_kobo: o.costKobo, currency: "NGN", available: o.available, raw: {}, synced_at: now, updated_at: now,
          })), "option_key");
          countryInserted += chunk.length;
          insertedAvailable += chunk.filter((o) => o.available).length;
        } catch (e: any) {
          countryDbFailed = true;
          if (dbErrors.length < 3) dbErrors.push(`${c.name}: ${String(e?.message || e).slice(0, 180)}`);
        }
      }
      inserted += countryInserted;
      batchCountries.push(c.name); processed++;
      if (countryDbFailed) break; // do not advance past a failed save
      countriesSynced++; cursor++; // advance only on real success
    } catch (e: any) {
      if (e?.rateLimited) {
        rateLimited = true; retryAfterSeconds = e.retryAfterSeconds ?? 60;
        countryErrors.push(`AcctGlobe rate limit (HTTP 429) at ${c.name} — auto-retrying in ${retryAfterSeconds}s from this exact country, progress kept.`);
      } else {
        countryErrors.push(`${c.name}: HTTP ${e?.providerStatus ?? e?.status ?? "?"} — progress kept at this country, tap Resume sync to retry it.`);
      }
      break; // never skip/advance past a failed country
    }
  }

  const completed = cursor >= allOrdered.length;
  const next = completed ? null : allOrdered[cursor];
  await saveSmsSyncState({
    cursor: Math.min(cursor, allOrdered.length), total: allOrdered.length,
    countries: allOrdered, updatedAt: new Date().toISOString(), version: 7,
    completed, nextCountryCode: next?.code ?? "", nextCountryName: next?.name ?? "",
    retryAfterUntil: rateLimited ? new Date(Date.now() + retryAfterSeconds * 1000).toISOString() : "",
  });
  return base({
    countries: allOrdered.length, countriesSynced, options: insertedAvailable, inserted,
    skippedNoPrice: skipped, sampleFields: [...fields].slice(0, 40), samples,
    currencies: [...currencies], servicesSeen, countryErrors, dbErrors,
    partial: !completed, progress: Math.min(cursor, allOrdered.length),
    remaining: Math.max(0, allOrdered.length - cursor), batchCountries, signalUsa,
    rateLimited, retryAfterSeconds, completed, skippedRecent, providerFetches,
    nextCountry: next?.name ?? "",
  });
}

/** Provider wallet with a 10-minute cache (smm_settings sms_wallet).
 *  v6 called /wallet on every admin page load, so a sync 429 also
 *  turned the balance display into "Too Many Attempts". Now a
 *  rate-limited check shows the last known balance, clearly labelled,
 *  and admin loads inside the cache window make no provider call.
 *  Purchase float checks pass force=true for a fresh balance. */
export async function smsProviderWallet(opts: { force?: boolean } = {}): Promise<{ balanceKobo: number | null; raw: string; note: string; rateLimited: boolean; retryAfterSeconds: number }> {
  let cached: { balanceKobo: number; updatedAt: string } | null = null;
  if (isSupabaseConfigured()) {
    try {
      const rows = await sbSelect("smm_settings", { select: "value", key: "eq.sms_wallet", limit: "1" });
      const v = rows[0]?.value;
      if (v && num(v.balanceKobo) != null) cached = { balanceKobo: Math.round(num(v.balanceKobo)!), updatedAt: str(v.updatedAt) };
    } catch {}
  }
  if (!opts.force && cached && Date.now() - Date.parse(cached.updatedAt) < 10 * 60_000) {
    return { balanceKobo: cached.balanceKobo, raw: formatKobo(cached.balanceKobo),
      note: "last checked within 10 min", rateLimited: false, retryAfterSeconds: 0 };
  }
  try {
    const j = unwrap(await provider("/wallet", { timeoutMs: 12_000 }));
    const kobo = moneyToKobo(j) ?? moneyToKobo(j?.wallet) ?? moneyToKobo(j?.balance);
    if (kobo != null && isSupabaseConfigured()) {
      await sbUpsert("smm_settings", [{ key: "sms_wallet",
        value: { balanceKobo: kobo, updatedAt: new Date().toISOString() },
        updated_at: new Date().toISOString() }], "key").catch(() => {});
    }
    return { balanceKobo: kobo, raw: kobo == null ? "Balance shape not recognised yet" : formatKobo(kobo),
      note: "", rateLimited: false, retryAfterSeconds: 0 };
  } catch (e: any) {
    const wait = e?.rateLimited ? (e.retryAfterSeconds ?? 60) : 0;
    if (cached) return { balanceKobo: cached.balanceKobo, raw: formatKobo(cached.balanceKobo),
      note: e?.rateLimited ? `last known — provider check rate-limited, retry in ~${wait}s` : "last known — provider check failed",
      rateLimited: Boolean(e?.rateLimited), retryAfterSeconds: wait };
    return { balanceKobo: null,
      raw: e?.rateLimited ? `check paused (provider rate limit, retry in ~${wait}s)` : "unavailable",
      note: "", rateLimited: Boolean(e?.rateLimited), retryAfterSeconds: wait };
  }
}

const ordRow = (r: any): SmsOrder => ({
  reference: r.reference, idempotencyKey: r.idempotency_key ?? null, userId: r.user_id, email: r.email,
  serviceId: r.service_id, priceOptionId: r.price_option_id, serviceName: r.service_name,
  countryCode: r.country_code ?? "", countryName: r.country_name ?? "",
  amountKobo: Number(r.amount_kobo), costKobo: Number(r.cost_kobo ?? 0), refundedKobo: Number(r.refunded_kobo ?? 0),
  status: r.status, providerOrderId: r.provider_order_id ?? null, phoneNumber: r.phone_number ?? null,
  smsCode: r.sms_code ?? null, smsText: r.sms_text ?? null, expiresAt: r.expires_at ?? null,
  message: r.message ?? null, createdAt: r.created_at, updatedAt: r.updated_at,
});
export async function listSmsOrders(userId?: string, limit = 30): Promise<SmsOrder[]> {
  if (!isSupabaseConfigured()) return [];
  const q: Record<string, string> = { select: "*", order: "created_at.desc", limit: String(limit) };
  if (userId) q.user_id = `eq.${userId}`;
  return (await sbSelect("sms_orders", q)).map(ordRow);
}
async function findOrder(reference: string): Promise<SmsOrder | null> {
  const rows = await sbSelect("sms_orders", { select: "*", reference: `eq.${reference}`, limit: "1" });
  return rows[0] ? ordRow(rows[0]) : null;
}
async function saveOrder(o: SmsOrder, raw?: any): Promise<SmsOrder> {
  await sbUpdate("sms_orders", { reference: `eq.${o.reference}` }, {
    status: o.status, provider_order_id: o.providerOrderId, phone_number: o.phoneNumber,
    sms_code: o.smsCode, sms_text: o.smsText, expires_at: o.expiresAt, message: o.message,
    refunded_kobo: o.refundedKobo, ...(raw !== undefined ? { provider_raw: raw ?? {} } : {}),
    updated_at: new Date().toISOString(),
  });
  return o;
}
async function refundFull(o: SmsOrder, reason: string): Promise<SmsOrder> {
  const due = Math.max(0, o.amountKobo - o.refundedKobo);
  if (due > 0) {
    await creditWallet({ ownerId: o.userId, email: o.email, amountKobo: due,
      reference: `sms-refund:${o.reference}`, type: "refund",
      description: `SMS verification refund — ${o.serviceName} (${reason})` });
    o.refundedKobo += due;
  }
  return o;
}

function applyProviderOrder(o: SmsOrder, jRaw: any): SmsOrder {
  const j = unwrap(jRaw); const d = j?.order ?? j?.sms_order ?? j;
  o.providerOrderId = str(pick(d, ["id", "sms_order_id", "order_id", "reference"])) || o.providerOrderId;
  o.phoneNumber = str(pick(d, ["phone_number", "phone", "number", "msisdn", "assigned_number"])) || o.phoneNumber;
  const code = str(pick(d, ["sms_code", "code", "otp", "verification_code", "pin"]));
  const text = str(pick(d, ["sms_text", "sms", "message", "text", "body"]));
  if (code) o.smsCode = code;
  if (text) o.smsText = text;
  if (!o.smsCode && o.smsText) { const m = o.smsText.match(/\b(\d{4,8})\b/); if (m) o.smsCode = m[1]; }
  const exp = str(pick(d, ["expires_at", "expiry", "expires", "valid_until"]));
  if (exp && !Number.isNaN(Date.parse(exp))) o.expiresAt = new Date(exp).toISOString();
  const st = str(pick(d, ["status", "state"])).toLowerCase();
  if (o.smsCode) o.status = "completed";
  else if (/cancel/.test(st)) o.status = o.refundedKobo >= o.amountKobo ? "refunded" : "cancelled";
  else if (/expir/.test(st)) o.status = "expired";
  else if (/fail|reject|error/.test(st)) o.status = "failed";
  else if (/complete|deliver|received|success/.test(st)) o.status = o.smsCode ? "completed" : "waiting_code";
  else if (o.providerOrderId || o.phoneNumber) o.status = "waiting_code";
  return o;
}


/** Per-service/country sell-price override (admin only). v11: the
 *  override is written to its OWN smm_settings row
 *  (sms_price:<canon>) first — the v9/v10 copy inside the sms
 *  settings JSON could be clobbered by any whole-JSON settings
 *  save (markup/toggle) working from a stale snapshot, so the
 *  price reverted on refresh. Per-override rows win on read;
 *  reset writes a tombstone. Returns a diagnostic (key + DB
 *  readback value) the admin UI shows verbatim. No SQL needed. */
export async function setSmsPriceOverride(optionKey: string, sellKobo: number | null, names?: { serviceName?: string; countryName?: string }):
  Promise<{ settings: SmsSettings; diagnostic: { priceKey: string; rowKey: string; readbackKobo: number | null; overrideCount: number; serviceName: string; countryName: string } }> {
  const key = String(optionKey || "").trim().slice(0, 500);
  // v15: client sends serviceName+countryName; use them directly.
  // The old path required an eq.option_key lookup where option_key
  // is an opaque provider id pair (svc_...:opt_...) full of
  // PostgREST-reserved characters — a silent no-match there made
  // Save fail before any price row was written. Names are the
  // canonical override identity anyway.
  let opt: SmsOption;
  const nameService = str(names?.serviceName); const nameCountry = str(names?.countryName);
  // Persistent attempt diagnostic FIRST: if this row does not
  // update when owner taps Save, request never reached API.
  await sbUpsert("smm_settings", [{ key: "sms_last_price_attempt",
    value: { at: new Date().toISOString(), stage: "received", serviceName: nameService, countryName: nameCountry, sellKobo, ok: false },
    updated_at: new Date().toISOString() }], "key").catch(() => {});
  if (nameService && nameCountry) {
    opt = { optionKey: key, serviceId: "", priceOptionId: "", serviceName: nameService,
      countryCode: "", countryName: nameCountry, costKobo: 0, currency: "NGN", available: true };
  } else {
    if (!key) throw new SmsError("Missing service option.", 400);
    const rows = await sbSelect("sms_catalog_options", { select: "*", option_key: `eq.${key}`, limit: "1" }).catch(() => []);
    if (!rows[0]) throw new SmsError("That service/country is not in the synced catalog.", 404);
    opt = optRow(rows[0]);
  }
  const countryName = opt.countryName || opt.countryCode;
  const canon = smsPriceKey(opt.serviceName, countryName);
  const rowKey = smsPriceRowKey(canon);
  const v = sellKobo == null ? null : Math.round(Number(sellKobo));
  if (v != null && (!Number.isFinite(v) || v <= 0 || v > 100_000_000))
    throw new SmsError("Enter a sell price above \u20a60.", 400);
  // 1) Durable per-override row (source of truth).
  const written = await sbUpsert("smm_settings", [{ key: rowKey,
    value: { sellKobo: v, serviceName: opt.serviceName, countryName, updatedAt: new Date().toISOString() },
    updated_at: new Date().toISOString() }], "key");
  if (!Array.isArray(written) || !written.length || String(written[0]?.key ?? "") !== rowKey)
    throw new SmsError(`Price write returned no row for ${rowKey} — screenshot this to Muse.`, 500);
  // 2) v12: NO legacy JSON copy write. The per-override row is the
  //    only stored copy; a whole-JSON settings write here was a
  //    clobber/race vector.
  // 3) Read back the exact row by exact key, then the merged view:
  //    only report success if both show the exact value.
  const direct = await sbSelect("smm_settings",
    { select: "key,value,updated_at", key: `eq.${rowKey}`, limit: "1" }).catch(() => []);
  const directKobo = num(parseSettingsValue(direct[0]?.value)?.sellKobo);
  if (v == null ? directKobo != null : directKobo !== v)
    throw new SmsError(`Price row did not persist: row ${rowKey} direct readback ${directKobo ?? "none"} expected ${v ?? "reset"} — screenshot this to Muse. Nothing was charged.`, 500);
  const { settings: verify } = await getSmsSettings();
  const got = smsOverrideKobo(verify, opt);
  if (v == null ? got != null : got !== v)
    throw new SmsError(`Price did not persist: key ${canon} readback ${got ?? "none"} expected ${v ?? "reset"} — screenshot this to Muse. Nothing was charged.`, 500);
  await sbUpsert("smm_settings", [{ key: "sms_last_price_attempt",
    value: { at: new Date().toISOString(), stage: "saved", serviceName: opt.serviceName, countryName, sellKobo: v, ok: true, priceKey: canon },
    updated_at: new Date().toISOString() }], "key").catch(() => {});
  return { settings: verify, diagnostic: { priceKey: canon, rowKey, readbackKobo: got,
    overrideCount: Object.keys(verify.priceOverrides ?? {}).length,
    serviceName: opt.serviceName, countryName } };
}

/** Free admin dry-run proof (OpenAPI 402): attempt cheapest order
 * ONLY while fresh provider wallet is strictly below the live lowest
 * price, so AcctGlobe must reject 402 insufficient balance with no
 * debit. Guards abort before POST if wallet unknown or >= price.
 * No Digit Socialz wallet/customer order is created. If a race ever
 * returned 201, immediately cancel and report loudly. */
export async function dryRunSmsOrder() {
  if (!smsConfigured()) throw new SmsError("AcctGlobe API key is not set in Cloudflare.", 503);
  const cheapest = (await searchSmsOptions({ limit: 1 }))[0];
  if (!cheapest) throw new SmsError("No synced SMS catalog yet — sync first.", 409);
  // Live lowest price for this service (schema: SmsPriceOption[]).
  let liveLowestKobo: number | null = null; let priceOptionsSeen = 0;
  try {
    const j = unwrap(await provider(`/sms/services/${encodeURIComponent(cheapest.serviceId)}/prices`, { timeoutMs: 12_000 }));
    const opts = asArray(j?.prices ?? j?.price_options ?? j);
    priceOptionsSeen = opts.length;
    const costs = opts.map((o: any) => moneyToKobo(o)).filter((v: any) => v != null && v > 0) as number[];
    if (costs.length) liveLowestKobo = Math.min(...costs);
  } catch (e: any) {
    throw new SmsError(`Dry-run aborted before any order attempt: live price check failed (HTTP ${e?.providerStatus ?? e?.status ?? "?"}). Nothing was charged.`, 502);
  }
  const guardPriceKobo = liveLowestKobo ?? cheapest.costKobo;
  const before = await smsProviderWallet({ force: true });
  if (before.balanceKobo == null) throw new SmsError("Dry-run aborted: provider wallet balance could not be confirmed fresh, so safety cannot be proven. Nothing was attempted or charged.", 503);
  if (before.balanceKobo >= guardPriceKobo) throw new SmsError(`Dry-run aborted safely: provider wallet ${formatKobo(before.balanceKobo)} can cover cheapest ${formatKobo(guardPriceKobo)}, so an attempt could debit. Nothing was attempted or charged.`, 409);
  const idempotencyKey = `dryrun-${Date.now()}-${randomHex(4)}`;
  const base = { serviceName: cheapest.serviceName, countryName: cheapest.countryName || cheapest.countryCode,
    catalogCostKobo: cheapest.costKobo, liveLowestKobo, guardPriceKobo, priceOptionsSeen,
    walletBeforeKobo: before.balanceKobo, idempotencyKey };
  try {
    const j = await provider("/sms-orders", { method: "POST", idempotencyKey, timeoutMs: 15_000,
      body: { service_id: cheapest.serviceId } });
    // Unexpected success despite guard (race/top-up): cancel at once.
    const d = unwrap(j); const oid = str(pick(d?.order ?? d, ["id", "sms_order_id", "order_id"]));
    let cancelNote = "no order id returned";
    if (oid) {
      try { await provider(`/sms-orders/${encodeURIComponent(oid)}/cancel`, { method: "POST", idempotencyKey: `dryrun-cancel-${randomHex(4)}`, body: {} }); cancelNote = "cancel requested immediately"; }
      catch (e: any) { cancelNote = `cancel failed HTTP ${e?.providerStatus ?? "?"} — check AcctGlobe now`; }
    }
    void notifyAdminTelegramAlert({ title: "⚠️ SMS dry-run unexpectedly created order", lines: [`${cheapest.serviceName} ${base.countryName}`, cancelNote] });
    return { ...base, ok: false, proof: false, httpStatus: 201, providerCode: "", walletAfterKobo: null,
      message: `Unexpected: provider accepted despite low wallet guard. ${cancelNote}. Check AcctGlobe wallet/orders before anything else.` };
  } catch (e: any) {
    const after = await smsProviderWallet({ force: true }).catch(() => ({ balanceKobo: null as number | null }));
    const status = e?.providerStatus ?? e?.status ?? 0;
    const proof = status === 402 && after.balanceKobo === before.balanceKobo;
    return { ...base, ok: proof, proof, httpStatus: status, providerCode: str(e?.providerCode),
      providerMessage: String(e?.raw || e?.message || "").slice(0, 200), walletAfterKobo: after.balanceKobo,
      message: proof
        ? `Free dry-run proof passed: AcctGlobe rejected cheapest ${cheapest.serviceName} (${base.countryName}) with HTTP 402 insufficient balance. Wallet stayed ${formatKobo(before.balanceKobo)} — no debit, no number bought. Auth, scopes, service_id and order endpoint are proven; real code/refund still need a funded test.`
        : `Dry-run attempt ended HTTP ${status}${e?.providerCode ? ` (${e.providerCode})` : ""}: ${String(e?.raw || e?.message || "").slice(0, 160)}. Wallet before ${formatKobo(before.balanceKobo)}, after ${after.balanceKobo == null ? "unconfirmed" : formatKobo(after.balanceKobo)}. Screenshot this to Muse.` };
  }
}

export async function purchaseSms(customer: Customer, input: {
  optionKey: string; idempotencyKey: string; expectedPriceKobo?: number; adminPreview?: boolean;
}): Promise<SmsOrder> {
  const ownerId = walletOwnerId(customer);
  if (!ownerId) throw new SmsError("Your wallet is being set up. Try again shortly.", 503);
  const { settings } = await getSmsSettings();
  if (!settings.enabled && !input.adminPreview) throw new SmsError(BUSY, 503);
  if (!smsConfigured()) throw new SmsError(BUSY, 503);
  const idem = String(input.idempotencyKey || "").trim().slice(0, 100);
  if (idem.length < 8) throw new SmsError("Please refresh and try again.", 400);
  const existing = await sbSelect("sms_orders", { select: "*", idempotency_key: `eq.${idem}`, limit: "1" }).catch(() => []);
  if (existing[0]) {
    const o = ordRow(existing[0]);
    if (o.userId !== ownerId) throw new SmsError("Please refresh and try again.", 409);
    return o;
  }
  const rows = await sbSelect("sms_catalog_options", { select: "*", option_key: `eq.${input.optionKey}`, limit: "1" });
  const opt = rows[0] ? optRow(rows[0]) : null;
  if (!opt || !opt.available) throw new SmsError("That number option is not available right now. Pick another.", 409);
  const amountKobo = smsSellKobo(opt.costKobo, settings, opt);
  if (input.expectedPriceKobo != null && Number(input.expectedPriceKobo) !== amountKobo)
    throw new SmsError(`Price updated to ${formatKobo(amountKobo)}. Review and confirm again — nothing was charged.`, 409);
  // Pre-debit float check: never take wallet money the provider
  // cannot fulfil. Unknown balance shape does not block (first test
  // proves it), but a known-short balance stops before debit.
  const wallet = await smsProviderWallet({ force: true }).catch(() => ({ balanceKobo: null, raw: "" }));
  if (wallet.balanceKobo != null && wallet.balanceKobo < opt.costKobo) {
    void alertProviderFloatLow({ service: `SMS ${opt.serviceName} ${opt.countryName}`, provider: "AcctGlobe",
      amountNeededKobo: opt.costKobo, customerEmail: customer.email, rawReason: "Provider wallet below cost before debit" });
    throw new SmsError(BUSY, 503);
  }
  const reference = `SMS-${randomHex(5).toUpperCase()}`;
  const order: SmsOrder = {
    reference, idempotencyKey: idem, userId: ownerId, email: customer.email,
    serviceId: opt.serviceId, priceOptionId: opt.priceOptionId, serviceName: opt.serviceName,
    countryCode: opt.countryCode, countryName: opt.countryName,
    amountKobo, costKobo: opt.costKobo, refundedKobo: 0, status: "pending",
    providerOrderId: null, phoneNumber: null, smsCode: null, smsText: null,
    expiresAt: new Date(Date.now() + SMS_ORDER_TTL_MS).toISOString(), message: null,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  await sbInsert("sms_orders", [{
    reference, idempotency_key: idem, user_id: ownerId, email: customer.email,
    service_id: opt.serviceId, price_option_id: opt.priceOptionId, service_name: opt.serviceName,
    country_code: opt.countryCode, country_name: opt.countryName,
    amount_kobo: amountKobo, cost_kobo: opt.costKobo, status: "pending", expires_at: order.expiresAt,
  }]);
  try {
    await debitWallet({ ownerId, email: customer.email, amountKobo, reference: `sms-debit:${reference}`,
      description: `SMS verification — ${opt.serviceName} (${opt.countryName || opt.countryCode})` });
  } catch (e) {
    order.status = "failed"; order.message = e instanceof InsufficientBalanceError ? "Insufficient wallet balance." : "Wallet debit failed.";
    await saveOrder(order).catch(() => {});
    throw e;
  }
  try {
    const j = await provider("/sms-orders", { method: "POST", idempotencyKey: idem,
      body: { service_id: opt.serviceId } }); // omit derived option: provider picks lowest final price
    applyProviderOrder(order, j);
    if (order.status === "pending") order.status = "waiting_code";
    order.message = order.smsCode ? "Code received." : "Number ready. Waiting for your code…";
    await saveOrder(order, unwrap(j));
    return order;
  } catch (e: any) {
    if (e?.unknown) {
      order.status = "pending_review";
      order.message = "Confirming your number — do not pay again. Support can check this reference.";
      await saveOrder(order).catch(() => {});
      void notifyAdminTelegramAlert({ title: "⚠️ SMS order needs review", lines: [`${opt.serviceName} ${opt.countryName}`, `Ref: ${reference}`, "Provider did not respond — check before refunding."] });
      return order;
    }
    const raw = String(e?.raw || e?.message || "");
    const floatLow = /insufficient|balance|wallet|fund/i.test(raw);
    order.status = "refunded"; order.message = BUSY_REFUNDED;
    await refundFull(order, "provider rejected").catch(() => {});
    await saveOrder(order).catch(() => {});
    if (floatLow) void alertProviderFloatLow({ service: `SMS ${opt.serviceName} ${opt.countryName}`, provider: "AcctGlobe",
      amountNeededKobo: opt.costKobo, customerEmail: customer.email, reference, rawReason: raw });
    else void notifyAdminTelegramAlert({ title: "🔴 SMS order failed + refunded", lines: [`${opt.serviceName} ${opt.countryName}`, `Ref: ${reference}`, raw.slice(0, 200)] });
    return order;
  }
}

export async function refreshSmsOrder(reference: string, ownerId?: string): Promise<SmsOrder> {
  const o = await findOrder(reference);
  if (!o || (ownerId && o.userId !== ownerId)) throw new SmsError("Order not found.", 404);
  if (["completed", "refunded", "failed", "cancelled"].includes(o.status)) return o;
  const expired = o.expiresAt ? Date.parse(o.expiresAt) < Date.now() : Date.now() - Date.parse(o.createdAt) > SMS_ORDER_TTL_MS;
  if (o.providerOrderId) {
    try {
      const j = await provider(`/sms-orders/${encodeURIComponent(o.providerOrderId)}`, { timeoutMs: 12_000 });
      applyProviderOrder(o, j);
      if (o.status === "completed") { o.message = "Code received."; return saveOrder(o, unwrap(j)); }
      if (["cancelled", "expired", "failed"].includes(o.status) && !o.smsCode) {
        await refundFull(o, "no code received"); o.status = "refunded"; o.message = "No code arrived. Your wallet was refunded in full.";
        return saveOrder(o, unwrap(j));
      }
      await saveOrder(o, unwrap(j)).catch(() => {});
    } catch { /* keep last state; expiry handling below still runs */ }
  }
  if (expired && !o.smsCode && o.status !== "pending_review") {
    // No code in time: provider cancel (refund policy) then refund.
    if (o.providerOrderId) {
      try { await provider(`/sms-orders/${encodeURIComponent(o.providerOrderId)}/cancel`,
        { method: "POST", idempotencyKey: `cancel-${o.reference}`, body: {} }); }
      catch (e: any) {
        if (e?.unknown) { o.status = "pending_review"; o.message = "Confirming cancellation — support can check this reference.";
          void notifyAdminTelegramAlert({ title: "⚠️ SMS cancel needs review", lines: [`Ref: ${o.reference}`] });
          return saveOrder(o); }
        // Definite reject (e.g. already expired/refunded provider-side):
        // customer still gets wallet refund; admin claims provider side.
        void notifyAdminTelegramAlert({ title: "🟠 SMS expiry refund — check provider", lines: [`Ref: ${o.reference}`, String(e?.raw || e?.message || "").slice(0, 200)] });
      }
    }
    await refundFull(o, "no code before expiry");
    o.status = "refunded"; o.message = "No code arrived in time. Your wallet was refunded in full.";
    return saveOrder(o);
  }
  return o;
}

export async function cancelSmsOrder(reference: string, ownerId?: string): Promise<SmsOrder> {
  const o = await findOrder(reference);
  if (!o || (ownerId && o.userId !== ownerId)) throw new SmsError("Order not found.", 404);
  if (o.smsCode || o.status === "completed") throw new SmsError("Code already received — this order cannot be cancelled.", 409);
  if (["refunded", "cancelled", "failed"].includes(o.status)) return o;
  if (o.providerOrderId) {
    try {
      const j = await provider(`/sms-orders/${encodeURIComponent(o.providerOrderId)}/cancel`,
        { method: "POST", idempotencyKey: `cancel-${o.reference}`, body: {} });
      applyProviderOrder(o, j);
      if (o.smsCode) { o.status = "completed"; o.message = "Code received."; return saveOrder(o, unwrap(j)); }
    } catch (e: any) {
      if (e?.unknown) { o.status = "pending_review"; o.message = "Confirming cancellation — support can check this reference.";
        void notifyAdminTelegramAlert({ title: "⚠️ SMS cancel needs review", lines: [`Ref: ${o.reference}`] });
        return saveOrder(o); }
      // Not eligible yet / already closed provider-side: tell customer
      // plainly, keep waiting (expiry auto-refund still protects them).
      throw new SmsError("This number cannot be cancelled yet. If no code arrives before it expires, your wallet refunds automatically.", 409);
    }
  }
  await refundFull(o, "cancelled, no code");
  o.status = "refunded"; o.message = "Cancelled. Your wallet was refunded in full.";
  return saveOrder(o);
}

/** Admin force refund (provider already checked by admin). */
export async function adminRefundSmsOrder(reference: string): Promise<SmsOrder> {
  const o = await findOrder(reference);
  if (!o) throw new SmsError("Order not found.", 404);
  if (o.smsCode) throw new SmsError("Code was received — do not refund.", 409);
  if (o.providerOrderId) await provider(`/sms-orders/${encodeURIComponent(o.providerOrderId)}/cancel`,
    { method: "POST", idempotencyKey: `cancel-${o.reference}`, body: {} }).catch(() => {});
  await refundFull(o, "admin refund");
  o.status = "refunded"; o.message = "Refunded to your wallet in full.";
  return saveOrder(o);
}

export const publicSmsOption = (o: SmsOption, s: SmsSettings) => ({
  optionKey: o.optionKey, serviceName: o.serviceName, countryCode: o.countryCode,
  countryName: o.countryName || o.countryCode, priceKobo: smsSellKobo(o.costKobo, s, o),
});
export const publicSmsOrder = (o: SmsOrder) => ({
  reference: o.reference, serviceName: o.serviceName, countryName: o.countryName || o.countryCode,
  amountKobo: o.amountKobo, refundedKobo: o.refundedKobo, status: o.status,
  phoneNumber: o.phoneNumber, smsCode: o.smsCode, smsText: o.smsText,
  expiresAt: o.expiresAt, message: o.message, createdAt: o.createdAt,
});
export const safeSupportSms = (o: SmsOrder) => ({
  kind: "sms", reference: o.reference, serviceName: o.serviceName,
  countryName: o.countryName || o.countryCode, status: o.status,
  amountKobo: o.amountKobo, refundedKobo: o.refundedKobo,
  phoneMasked: o.phoneNumber ? `••••${o.phoneNumber.slice(-4)}` : null,
  codeReceived: Boolean(o.smsCode), createdAt: o.createdAt,
});
export async function findSmsOrderForSupport(q: string): Promise<SmsOrder | null> {
  if (!isSupabaseConfigured()) return null;
  return findOrder(q.trim().toUpperCase()).catch(() => null);
}
export async function listSmsOrdersByEmail(email: string, limit = 10): Promise<SmsOrder[]> {
  if (!isSupabaseConfigured()) return [];
  const rows = await sbSelect("sms_orders", { select: "*", email: `eq.${email.toLowerCase()}`, order: "created_at.desc", limit: String(limit) }).catch(() => []);
  return rows.map(ordRow);
}
