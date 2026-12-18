import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/admin-audit";
import { adminReviewStore, adminSetStoreStatus, getStoreBySlug, listAllStores, SellerSetupPendingError, updateStore } from "@/lib/seller-stores";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Admin only." }, { status: 401 });
  try {
    const stores = await listAllStores();
    return NextResponse.json({ stores, pendingCount: stores.filter((s) => s.status === "pending").length });
  } catch (e) { return NextResponse.json({ stores: [], pendingCount: 0, setupPending: e instanceof SellerSetupPendingError,
    error: e instanceof Error ? e.message : "Failed." }, { status: e instanceof SellerSetupPendingError ? 200 : 500 }); }
}
export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Admin only." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === "approve" || body.action === "reject") {
      const store = await adminReviewStore(String(body.id), body.action, String(body.reason ?? ""));
      await logAdminAudit(req, `seller_${body.action}`, `${store.name} (${store.slug})`);
    } else if (body.action === "status") {
      await adminSetStoreStatus(String(body.id), body.status === "suspended" ? "suspended" : "active");
      await logAdminAudit(req, "seller_status", `${String(body.id)} -> ${body.status}`);
    } else if (body.action === "subaccount") {
      const store = await getStoreBySlug(String(body.slug ?? ""));
      if (!store) throw new Error("Store not found.");
      const code = String(body.code ?? "").trim();
      if (code && !/^ACCT_[A-Za-z0-9]+$/.test(code)) throw new Error("Subaccount code should look like ACCT_xxxx.");
      await updateStore(store, { paystack_subaccount: code });
      await logAdminAudit(req, "seller_subaccount", `${store.name} (${store.slug})`);
    } else throw new Error("Unknown action.");
    return NextResponse.json({ ok: true });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Failed." }, { status: 400 }); }
}
