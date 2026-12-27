import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/admin-audit";
import { smsStatus, saveSmsSettings, syncSmsCatalog, smsProviderWallet, listSmsOrders, smsCatalogStats, getSmsSyncState, smsSellKobo, smsOverrideKobo, smsPriceKey, refreshSmsOrder, adminRefundSmsOrder, dryRunSmsOrder, searchSmsOptions, setSmsPriceOverride, SmsError } from "@/lib/sms-verification";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" };

export async function GET(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const sp = new URL(req.url).searchParams;
  const priceQ = sp.get("q") ?? ""; const priceCountry = sp.get("country") ?? "";
  const [st, wallet, orders, stats, syncState, priceFound] = await Promise.all([
    smsStatus(), smsProviderWallet().catch(() => ({ balanceKobo: null, raw: "unavailable", note: "", rateLimited: false, retryAfterSeconds: 0 })),
    listSmsOrders(undefined, 50).catch(() => []),
    smsCatalogStats().catch(() => ({ total: 0, available: 0, cheapest: [] })),
    getSmsSyncState().catch(() => null),
    searchSmsOptions({ q: priceQ, country: priceCountry, limit: 50 }).catch(() => []),
  ]);
  const priceRow = (o: any) => { const sellKobo = smsSellKobo(o.costKobo, st.settings, o);
    const overrideKobo = smsOverrideKobo(st.settings, o);
    return { optionKey: o.optionKey, serviceName: o.serviceName, countryName: o.countryName || o.countryCode,
      priceKey: smsPriceKey(o.serviceName, o.countryName || o.countryCode),
      costKobo: o.costKobo, sellKobo, profitKobo: sellKobo - o.costKobo, overrideKobo }; };
  return NextResponse.json({
    configured: st.configured, ready: st.ready, enabled: st.enabled, settings: st.settings,
    providerBalanceKobo: wallet.balanceKobo, providerBalanceRaw: wallet.raw,
    providerWalletNote: wallet.note ?? "", providerWalletRateLimited: Boolean(wallet.rateLimited),
    optionsTotal: stats.total, optionsAvailable: stats.available,
    syncProgress: syncState ? { cursor: syncState.completed ? syncState.total : syncState.cursor,
      total: syncState.total, updatedAt: syncState.updatedAt, completed: Boolean(syncState.completed),
      nextCountry: syncState.nextCountryName ?? "" } : null,
    cheapest: stats.cheapest.map(priceRow),
    priceRows: priceFound.map(priceRow),
    overrideCount: Object.keys(st.settings.priceOverrides ?? {}).length,
    smsVersion: st.version,
    // v12 diagnostic: raw stored override rows straight from DB, so
    // the owner screen itself proves what is persisted.
    overrideRows: st.overrideRows, overrideRowsError: st.overrideRowsError, lastPriceAttempt: st.lastPriceAttempt ?? null,
    orders: orders.map((o) => ({ reference: o.reference, email: o.email, serviceName: o.serviceName,
      countryName: o.countryName || o.countryCode, amountKobo: o.amountKobo, costKobo: o.costKobo,
      refundedKobo: o.refundedKobo, status: o.status, codeReceived: Boolean(o.smsCode),
      phoneMasked: o.phoneNumber ? `••••${o.phoneNumber.slice(-4)}` : null, createdAt: o.createdAt })),
  }, { headers: H });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  try {
    if (b.action === "sync") {
      const r = await syncSmsCatalog({ restart: b.restart === true });
      await logAdminAudit(req, "sms_catalog_sync", JSON.stringify(r)).catch(() => {});
      return NextResponse.json({ ok: true, ...r }, { headers: H });
    }
    if (b.action === "settings") {
      const settings = await saveSmsSettings({
        ...(typeof b.enabled === "boolean" ? { enabled: b.enabled } : {}),
        ...(b.markupPercent != null ? { markupPercent: Number(b.markupPercent) } : {}),
        ...(b.markupFixedKobo != null ? { markupFixedKobo: Number(b.markupFixedKobo) } : {}),
        ...(b.minPriceKobo != null ? { minPriceKobo: Number(b.minPriceKobo) } : {}), ...(b.usdRateNgn != null ? { usdRateNgn: Number(b.usdRateNgn) } : {}),
      });
      await logAdminAudit(req, "sms_settings", JSON.stringify(settings)).catch(() => {});
      return NextResponse.json({ ok: true, settings }, { headers: H });
    }
    if (b.action === "price_override") {
      const { settings, diagnostic } = await setSmsPriceOverride(String(b.optionKey ?? ""),
        b.sellKobo == null ? null : Number(b.sellKobo),
        { serviceName: String(b.serviceName ?? ""), countryName: String(b.countryName ?? "") });
      await logAdminAudit(req, "sms_price_override", `${diagnostic.priceKey} -> ${diagnostic.readbackKobo ?? "reset"}`).catch(() => {});
      return NextResponse.json({ ok: true, settings, diagnostic,
        overrideCount: diagnostic.overrideCount }, { headers: H });
    }
    if (b.action === "dry_run") {
      const r = await dryRunSmsOrder();
      await logAdminAudit(req, "sms_dry_run", JSON.stringify(r)).catch(() => {});
      return NextResponse.json({ ...r }, { headers: H });
    }
    if (b.action === "refresh") {
      const o = await refreshSmsOrder(String(b.reference ?? ""));
      return NextResponse.json({ ok: true, status: o.status }, { headers: H });
    }
    if (b.action === "refund") {
      const o = await adminRefundSmsOrder(String(b.reference ?? ""));
      await logAdminAudit(req, "sms_refund", o.reference).catch(() => {});
      return NextResponse.json({ ok: true, status: o.status }, { headers: H });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400, headers: H });
  } catch (e) {
    if (e instanceof SmsError) return NextResponse.json({ error: e.message }, { status: e.status, headers: H });
    // Admin-only diagnostics: never collapse to a generic message
    // (that hid the v3 sync failure). Sanitise anything key-like.
    const detail = String(e instanceof Error ? e.message : e)
      .replace(/Bearer\s+\S+/gi, "Bearer ***")
      .replace(/ag_live_\S+/g, "ag_live_***")
      .slice(0, 400);
    console.error("[admin/sms] failed:", detail);
    return NextResponse.json({ error: `SMS admin action failed: ${detail} — screenshot this exact message to Muse. Nothing was charged.` }, { status: 500, headers: H });
  }
}
