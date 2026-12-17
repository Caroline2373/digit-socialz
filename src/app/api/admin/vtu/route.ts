import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { adminSavePlan, adminSaveSettings, catalogueApply, cataloguePreview, getVtuCatalog, listVtuTxns, clubkonnectConfigured, providerFloatKobo, resolvePendingVtu, resolveStalePendingVtu, VtuError, vtuMockMode, vtyieldConfigured, vtyieldFloatKobo, vtyieldPreview, vtyieldApply } from "@/lib/vtu";
import { logAdminAudit } from "@/lib/admin-audit";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" };
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  /* Resolve stale pending rows against the provider before
     listing, so opening admin is enough to unstick them. */
  await resolveStalePendingVtu({ limit: 5 }).catch(() => []);
  const [{ plans, settings, setupPending }, history, floatKobo, vtyieldFloat] = await Promise.all([
    getVtuCatalog(), listVtuTxns(undefined, 50), providerFloatKobo(), vtyieldFloatKobo(),
  ]);
  return NextResponse.json({ plans, settings, setupPending, transactions: history.txns,
    providerConfigured: clubkonnectConfigured(), demo: vtuMockMode(), floatKobo,
    vtyieldConfigured: vtyieldConfigured(), vtyieldFloatKobo: vtyieldFloat }, { headers: H });
}
export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const b = await req.json();
    if (b.kind === "settings") {
      const settings = await adminSaveSettings(b.settings);
      await logAdminAudit(req, "vtu_settings", JSON.stringify(settings));
      return NextResponse.json({ ok: true, settings }, { headers: H });
    }
    if (b.kind === "requery") {
      const r = await resolvePendingVtu(String(b.reference ?? ""));
      await logAdminAudit(req, "vtu_requery",
        `${r.transaction.reference} -> ${r.action} (${r.providerStatus || "n/a"})`);
      return NextResponse.json({ ok: true, ...r }, { headers: H });
    }
    if (b.kind === "catalogue_preview") {
      return NextResponse.json({ ok: true, matches: await cataloguePreview() }, { headers: H });
    }
    if (b.kind === "vtyield_preview") {
      return NextResponse.json({ ok: true, matches: await vtyieldPreview() }, { headers: H });
    }
    if (b.kind === "vtyield_apply") {
      const updated = await vtyieldApply(b.selections);
      await logAdminAudit(req, "vtu_vtyield_sync", updated.map(u=>`${u.planId}:${u.code} cost ${u.costKobo} sell ${u.priceKobo}`).join(", ") || "no changes");
      return NextResponse.json({ ok: true, updated }, { headers: H });
    }
    if (b.kind === "catalogue_apply") {
      const updated = await catalogueApply(b.selections);
      await logAdminAudit(req, "vtu_catalogue_sync", updated.map(u=>`${u.planId}:${u.code} cost ${u.costKobo} sell ${u.priceKobo}`).join(", ") || "no changes");
      return NextResponse.json({ ok: true, updated }, { headers: H });
    }
    const plan = await adminSavePlan(b.plan);
    await logAdminAudit(req, "vtu_plan_saved", `${plan.id} price ${plan.priceKobo} active ${plan.active}`);
    return NextResponse.json({ ok: true, plan }, { headers: H });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Failed" },
      { status: e instanceof VtuError ? e.status : 400, headers: H });
  }
}
