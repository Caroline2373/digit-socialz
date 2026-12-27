/**
 * Pure SMS pricing helpers (no DB/provider imports) so canonical-key
 * behaviour is unit-testable: scripts/test-sms-pricing.mjs.
 *
 * Canonical key: one override per service+country. Provider catalog
 * contains duplicate rows (e.g. Signal/United States x3, distinct
 * service ids, same cost, possibly different casing/spacing) — an
 * override saved on one duplicate MUST apply to all of them, or a
 * refresh that surfaces a different duplicate looks like the price
 * "reverted".
 */
export const smsPriceKey = (serviceName: string, countryName: string) =>
  `svc:${norm(serviceName)}|${norm(countryName)}`;
const norm = (v: string) =>
  String(v ?? "").normalize("NFKD").trim().toLowerCase().replace(/\s+/g, " ");

export interface SmsPricingSettings {
  markupPercent: number;
  markupFixedKobo: number;
  minPriceKobo: number;
  priceOverrides?: Record<string, number>;
}

export const smsOverrideKobo = (
  s: SmsPricingSettings,
  o: { optionKey?: string; serviceName?: string; countryName?: string },
): number | null => {
  const canon = o.serviceName && o.countryName
    ? Number(s.priceOverrides?.[smsPriceKey(o.serviceName, o.countryName)]) : NaN;
  if (Number.isFinite(canon) && canon > 0) return Math.round(canon);
  const legacy = o.optionKey ? Number(s.priceOverrides?.[o.optionKey]) : NaN;
  return Number.isFinite(legacy) && legacy > 0 ? Math.round(legacy) : null;
};

export const smsSellKobo = (
  costKobo: number,
  s: SmsPricingSettings,
  option?: string | { optionKey?: string; serviceName?: string; countryName?: string },
): number => {
  const override = smsOverrideKobo(s, typeof option === "string" ? { optionKey: option } : option ?? {});
  if (override) return override;
  return Math.max(s.minPriceKobo || 0,
    Math.ceil(costKobo * (1 + Math.max(0, s.markupPercent) / 100)) + Math.max(0, s.markupFixedKobo || 0));
};

/** Settings-row key for one override. Overrides live in their OWN
 *  smm_settings rows (sms_price:<canon>), not only inside the sms
 *  settings JSON: saveSmsSettings is a whole-JSON read-modify-write,
 *  so any concurrent/stale settings save (markup, toggle) could
 *  clobber priceOverrides embedded in that JSON and the custom price
 *  silently reverted on refresh. A per-override row cannot be
 *  clobbered by a settings save. Reset writes a tombstone
 *  ({sellKobo:null}) so a stale legacy JSON copy cannot resurrect it. */
export const SMS_PRICE_ROW_PREFIX = "sms_price:";
export const smsPriceRowKey = (canonKey: string) => `${SMS_PRICE_ROW_PREFIX}${canonKey}`;

/** smm_settings.value is jsonb, but parse defensively: if a row ever
 *  comes back as a JSON string (text column / double-encoded write),
 *  property access on the string silently yields undefined and every
 *  override looks deleted. Always normalise to an object. */
export function parseSettingsValue(v: any): Record<string, any> {
  if (v && typeof v === "object" && !Array.isArray(v)) return v;
  if (typeof v === "string" && v.trim()) {
    try { const p = JSON.parse(v); if (p && typeof p === "object" && !Array.isArray(p)) return p; } catch {}
  }
  return {};
}

/** Merge legacy JSON overrides with per-override rows. Rows win;
 *  tombstones delete. */
export function mergePriceOverrides(
  legacy: Record<string, number> | undefined,
  rows: { key: string; value: any }[],
): Record<string, number> {
  const out: Record<string, number> = { ...(legacy ?? {}) };
  for (const r of rows ?? []) {
    if (!r?.key?.startsWith(SMS_PRICE_ROW_PREFIX)) continue;
    const canon = r.key.slice(SMS_PRICE_ROW_PREFIX.length);
    if (!canon) continue;
    const v = parseSettingsValue(r.value)?.sellKobo;
    if (v == null) { delete out[canon]; continue; }
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) out[canon] = Math.min(100_000_000, Math.round(n));
  }
  return out;
}
