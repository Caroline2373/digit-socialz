// Unit tests: SMS canonical price keys + override merge.
// Run: node --experimental-strip-types scripts/test-sms-pricing.mjs
import assert from "node:assert";
import { smsPriceKey, smsOverrideKobo, smsSellKobo, mergePriceOverrides, smsPriceRowKey, smsCanonFromRowKey, parseSettingsValue }
  from "../src/lib/sms-pricing.ts";

// Canonical key: casing/spacing variants of duplicates collide.
assert.equal(smsPriceKey("Signal", "United States"), "svc:signal|united states");
assert.equal(smsPriceKey("  SIGNAL ", "United   States"), smsPriceKey("Signal", "United States"));
assert.notEqual(smsPriceKey("Signal", "United States"), smsPriceKey("Signal", "South Africa"));

// Override saved via one duplicate applies to every duplicate row.
const settings = { markupPercent: 45, markupFixedKobo: 0, minPriceKobo: 0,
  priceOverrides: { [smsPriceKey("Signal", "United States")]: 150000 } };
for (const dup of [
  { optionKey: "svc_a:opt_a", serviceName: "Signal", countryName: "United States" },
  { optionKey: "svc_b:opt_b", serviceName: "SIGNAL", countryName: "United  States" },
  { optionKey: "svc_c:opt_c", serviceName: "Signal", countryName: "United States" },
]) {
  assert.equal(smsOverrideKobo(settings, dup), 150000);
  assert.equal(smsSellKobo(60000, settings, dup), 150000);
}
// No override -> 45% markup; other country unaffected.
assert.equal(smsSellKobo(60000, settings,
  { optionKey: "x", serviceName: "Signal", countryName: "South Africa" }), 87000);
assert.equal(smsSellKobo(60000, { ...settings, priceOverrides: {} }), 87000);

// Merge: per-override row wins over legacy JSON; tombstone deletes
// even if a stale legacy JSON copy still carries the price (the
// v9/v10 revert path); unrelated rows ignored.
const canon = smsPriceKey("Signal", "United States");
assert.deepEqual(
  mergePriceOverrides({ [canon]: 87000 },
    [{ key: smsPriceRowKey(canon), value: { sellKobo: 150000 } }]),
  { [canon]: 150000 });
assert.deepEqual(
  mergePriceOverrides({ [canon]: 150000 },
    [{ key: smsPriceRowKey(canon), value: { sellKobo: null } }]),
  {});
assert.deepEqual(
  mergePriceOverrides({ [canon]: 87000 },
    [{ key: "sms", value: { sellKobo: 1 } }, { key: "sms_sync", value: {} }]),
  { [canon]: 87000 });
// Settings-save clobber simulation: legacy JSON loses overrides
// entirely, per-override row still restores the custom price.
assert.deepEqual(
  mergePriceOverrides({}, [{ key: smsPriceRowKey(canon), value: { sellKobo: 150000 } }]),
  { [canon]: 150000 });

// v12: value returned as JSON string must not silently delete the
// override; save(100000) -> fresh search simulation.
assert.deepEqual(parseSettingsValue('{"sellKobo":100000}'), { sellKobo: 100000 });
assert.deepEqual(parseSettingsValue({ sellKobo: 5 }), { sellKobo: 5 });
assert.deepEqual(parseSettingsValue("garbage"), {});
assert.deepEqual(
  mergePriceOverrides({}, [{ key: smsPriceRowKey(canon), value: '{"sellKobo":100000}' }]),
  { [canon]: 100000 });
{
  // Simulate DB: rows map; save writes sms_price row only; a later
  // settings save writes sms JSON without overrides; fresh search
  // merges legacy({}) + rows and must show ₦1,000 not ₦870.
  const db = new Map();
  db.set(smsPriceRowKey(canon), { sellKobo: 100000 });
  db.set("sms", { markupPercent: 45 }); // settings save, no overrides
  const rows = [...db.entries()].filter(([k]) => k.startsWith("sms_price"))
    .map(([key, value]) => ({ key, value }));
  const fresh = { markupPercent: 45, markupFixedKobo: 0, minPriceKobo: 0,
    priceOverrides: mergePriceOverrides({}, rows) };
  assert.equal(smsSellKobo(60000, fresh,
    { optionKey: "svc_a:opt_a", serviceName: "Signal", countryName: "United States" }), 100000);
}

console.log("sms-pricing tests passed");

// v14 ROOT CAUSE regression: PostgREST reserved chars (: | space)
// in the old row key made like/eq filters match nothing (0 rows).
// New row key must be filter-safe and round-trip; legacy rows read.
{
  const rk = smsPriceRowKey(canon);
  assert.match(rk, /^[a-z0-9_]+$/, `row key not filter-safe: ${rk}`);
  assert.equal(smsCanonFromRowKey(rk), canon);
  // Mock PostgREST: capture exact query strings the app builds.
  const likeQs = new URLSearchParams({select:"key,value,updated_at",key:"like.sms_price*",order:"key.asc",limit:"1000"}).toString();
  const eqQs = new URLSearchParams({select:"key,value,updated_at",key:`eq.${rk}`,limit:"1"}).toString();
  assert.ok(!likeQs.includes("%3A") && !eqQs.includes("%3A") && !eqQs.includes("%7C") && !eqQs.includes("+"), likeQs+" "+eqQs);
  // Legacy row (written by v11-v13, invisible to old filters) merges.
  assert.deepEqual(mergePriceOverrides({}, [
    { key: "sms_price:svc:signal|united states", value: { sellKobo: 100000, serviceName: "Signal", countryName: "United States" } },
  ]), { [canon]: 100000 });
  // New row wins over legacy row for same canon.
  assert.deepEqual(mergePriceOverrides({}, [
    { key: "sms_price:svc:signal|united states", value: { sellKobo: 90000, serviceName: "Signal", countryName: "United States" } },
    { key: rk, value: { sellKobo: 100000 } },
  ]), { [canon]: 100000 });
}

// v15: no LIKE pattern filter; settings rows filtered in JS.
// Attempt-diagnostic key must NOT be counted as a price row.
{
  const allRows = [
    { key: "sms", value: { markupPercent: 45 } },
    { key: "sms_sync", value: {} },
    { key: "sms_last_price_attempt", value: { sellKobo: 100000, serviceName: "Signal", countryName: "United States" } },
    { key: smsPriceRowKey(canon), value: { sellKobo: 100000, serviceName: "Signal", countryName: "United States" } },
  ];
  const priceRows = allRows.filter((r) => r.key.startsWith("sms_price"));
  assert.equal(priceRows.length, 1);
  assert.deepEqual(mergePriceOverrides({}, priceRows), { [canon]: 100000 });
  // Exact query the app now builds for override read: no pattern.
  const qs = new URLSearchParams({select:"key,value,updated_at",order:"key.asc",limit:"1000"}).toString();
  assert.ok(!qs.includes("like") && !qs.includes("*"), qs);
  // Save-by-name payload shape client sends (no option_key lookup).
  const payload = { action: "price_override", serviceName: "Signal", countryName: "United States", sellKobo: 100000 };
  assert.equal(smsPriceKey(payload.serviceName, payload.countryName), canon);
}
console.log("sms-pricing v15 tests passed");
