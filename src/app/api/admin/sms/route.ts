import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/admin-audit";
import { smsStatus, saveSmsSettings, syncSmsCatalog, smsProviderWallet, listSmsOrders, listSmsOptions, refreshSmsOrder, adminRefundSmsOrder, SmsError } from "@/lib/sms-verification";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" };

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const [st, wallet, orders, options] = await Promise.all([
    smsStatus(), smsProviderWallet().catch(() => ({ balanceKobo: null, raw: "unavailable" })),
    listSmsOrders(undefined, 50).catch(() => []), listSmsOptions(false).catch(() => []),
  ]);
  return NextResponse.json({
    configured: st.configured, ready: st.ready, enabled: st.enabled, settings: st.settings,
    providerBalanceKobo: wallet.balanceKobo, providerBalanceRaw: wallet.raw,
    optionsTotal: options.length, optionsAvailable: options.filter((o) => o.available).length,
    cheapest: options.filter((o) => o.available).sort((a, b) => a.costKobo - b.costKobo).slice(0, 10)
      .map((o) => ({ serviceName: o.serviceName, countryName: o.countryName || o.countryCode, costKobo: o.costKobo })),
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
      const r = await syncSmsCatalog();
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
    console.error("[admin/sms] failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "SMS admin action failed. Check SQL is run and the API key scopes include catalog/sms/wallet." }, { status: 500, headers: H });
  }
}
