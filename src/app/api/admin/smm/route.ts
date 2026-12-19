import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/admin-audit";
import {
  smmStatus, listSmmServices, listSmmOrders, adminSyncSmmServices,
  adminSaveSmmSettings, adminSetSmmServiceActive, adminBulkSetSmmServicesActive,
  smmProviderBalance, refreshSmmOrder, adminForceCancelSmmOrder, smmPriceKobo, smmCostKobo, smmProfitKobo,
  SMM_MIN_PROFIT_KOBO, SMM_MIN_MARGIN_PERCENT, SmmError, smmBalanceDisplay,
} from "@/lib/smm";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" };

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const st = await smmStatus();
  const [services, orders, balance] = await Promise.all([
    listSmmServices().catch(() => []),
    listSmmOrders(undefined, 50).catch(() => []),
    st.configured ? smmProviderBalance().catch(() => null) : Promise.resolve(null),
  ]);
  return NextResponse.json({
    enabled: st.enabled, envEnabled: st.envEnabled, configured: st.configured,
    ready: st.ready, setupPending: st.setupPending, settings: st.settings,
    pricingSafe: st.pricingSafe, providerHost: st.providerHost,
    syncRequired: st.syncRequired, minProfitKobo: SMM_MIN_PROFIT_KOBO,
    minMarginPercent: SMM_MIN_MARGIN_PERCENT,
    balance, balanceDisplay: smmBalanceDisplay(balance),
    services: services.map((s) => ({
      ...s,
      costPer1000Kobo: st.syncRequired ? 0 : smmCostKobo(s.rate, 1000, st.settings.fxNgnPerUnit),
      pricePer1000Kobo: st.syncRequired ? 0 : smmPriceKobo(s.rate, 1000, st.settings),
      profitPer1000Kobo: st.syncRequired ? 0 : smmProfitKobo(s.rate, 1000, st.settings),
    })),
    orders,
  }, { headers: H });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const b = await req.json();
    if (b.kind === "sync") {
      const r = await adminSyncSmmServices();
      await logAdminAudit(req, "smm_sync", `${r.synced} services, ${r.removed} old removed, currency=${r.currency} fx=${r.fxNgnPerUnit} providerChanged=${r.providerChanged}`);
      return NextResponse.json({ ok: true, ...r }, { headers: H });
    }
    if (b.kind === "settings") {
      const settings = await adminSaveSmmSettings(b.settings ?? {});
      await logAdminAudit(req, "smm_settings", `enabled=${settings.enabled} markup=${settings.markupPercent}% fx=${settings.fxNgnPerUnit}`);
      return NextResponse.json({ ok: true, settings }, { headers: H });
    }
    if (b.kind === "service_active") {
      await adminSetSmmServiceActive(String(b.id ?? ""), b.active === true);
      await logAdminAudit(req, "smm_service_active", `${b.id} -> ${b.active === true}`);
      return NextResponse.json({ ok: true }, { headers: H });
    }
    if (b.kind === "bulk_service_active") {
      const r = await adminBulkSetSmmServicesActive(b.active === true, b.platform ? String(b.platform) : undefined);
      await logAdminAudit(req, "smm_bulk_service_active",
        `${r.platform ?? "all"} -> ${b.active === true} (${r.changed} changed, ${r.on}/${r.total} on)`);
      return NextResponse.json({ ok: true, ...r }, { headers: H });
    }
    if (b.kind === "refresh") {
      const order = await refreshSmmOrder(String(b.reference ?? ""));
      await logAdminAudit(req, "smm_refresh", `${order.reference} -> ${order.status}`);
      return NextResponse.json({ ok: true, order }, { headers: H });
    }
    if (b.kind === "force_cancel") {
      const order = await adminForceCancelSmmOrder(String(b.reference ?? ""));
      await logAdminAudit(req, "smm_force_cancel", `${order.reference} -> ${order.status}, refunded ${order.refundedKobo} kobo`);
      return NextResponse.json({ ok: true, order }, { headers: H });
    }
    return NextResponse.json({ error: "Unknown action." }, { status: 400, headers: H });
  } catch (e) {
    if (e instanceof SmmError) return NextResponse.json({ error: e.message }, { status: e.status, headers: H });
    console.error("[admin/smm] failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500, headers: H });
  }
}
