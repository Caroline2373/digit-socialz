import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/admin-audit";
import {
  smmStatus, listSmmServices, listSmmOrders, adminSyncSmmServices,
  adminSaveSmmSettings, adminSetSmmServiceActive, adminBulkSetSmmServicesActive,
  smmProviderBalance, refreshSmmOrder, adminForceCancelSmmOrder, smmSellRatePer1000Kobo, smmCostKobo, smmProfitKobo,
  SMM_MIN_MARGIN_PERCENT, SmmError, smmBalanceDisplay,
  smmServiceHealth, smmServiceOrderable, adminEnableAllSmmServices, sweepSmmStability,
} from "@/lib/smm";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" };

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const st = await smmStatus();
  const [services, orders, balance] = await Promise.all([
    listSmmServices().catch(() => []),
    listSmmOrders(undefined, 500).catch(() => []),
    st.configured ? smmProviderBalance().catch(() => null) : Promise.resolve(null),
  ]);
  const health = smmServiceHealth(services, orders, st.settings);
  return NextResponse.json({
    enabled: st.enabled, envEnabled: st.envEnabled, configured: st.configured,
    ready: st.ready, setupPending: st.setupPending, settings: st.settings,
    pricingSafe: st.pricingSafe, providerHost: st.providerHost,
    syncRequired: st.syncRequired,
    minMarginPercent: SMM_MIN_MARGIN_PERCENT,
    balance, balanceDisplay: smmBalanceDisplay(balance),
    stability: {
      autoOffCount: Object.keys(st.settings.stability?.autoOff ?? {}).length,
      lastSweepAt: st.settings.stability?.lastSweepAt ?? null,
      allOnAt: st.settings.stability?.allOnAt ?? null,
      orderableTotal: services.filter((x) => smmServiceOrderable(x)).length,
      orderableOn: services.filter((x) => x.active && smmServiceOrderable(x)).length,
      nonOrderable: services.filter((x) => !smmServiceOrderable(x)).length,
    },
    services: services.map((s) => ({
      ...s,
      orderable: smmServiceOrderable(s),
      health: (() => { const h = health.get(s.providerServiceId); return h ? { score: h.score, label: h.label, completed: h.completed, partial: h.partial, failed: h.failed, stuck: h.stuck, autoOffReason: h.autoOffReason, autoOffAt: h.autoOffAt } : null; })(),
      costPer1000Kobo: st.syncRequired ? 0 : smmCostKobo(s.rate, 1000, st.settings.fxNgnPerUnit),
      pricePer1000Kobo: st.syncRequired ? 0 : smmSellRatePer1000Kobo(s.rate, st.settings),
      profitPer1000Kobo: st.syncRequired ? 0 : smmProfitKobo(s.rate, 1000, st.settings),
    })),
    orders: orders.slice(0, 50),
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
    if (b.kind === "enable_all") {
      const r = await adminEnableAllSmmServices();
      await logAdminAudit(req, "smm_enable_all",
        `${r.on}/${r.orderable} orderable on (${r.changed} changed, ${r.skippedNonOrderable} non-Default hidden, ${r.skippedAutoOff} auto-off kept off, sweep cancelled ${r.sweepCancelled}, auto-off ${r.sweepAutoOff})`);
      return NextResponse.json({ ok: true, ...r }, { headers: H });
    }
    if (b.kind === "stability_sweep") {
      const r = await sweepSmmStability(true);
      await logAdminAudit(req, "smm_stability_sweep", `cancelled ${r.cancelled}, auto-off ${r.autoOff}`);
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
