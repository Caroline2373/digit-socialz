import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { adminSetStoreStatus, listAllStores, SellerSetupPendingError, updateStore, getStoreBySlug } from "@/lib/seller-stores";
export const dynamic = "force-dynamic";
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Admin only." }, { status: 401 });
  try { return NextResponse.json({ stores: await listAllStores() }); }
  catch (e) { return NextResponse.json({ stores: [], setupPending: e instanceof SellerSetupPendingError,
    error: e instanceof Error ? e.message : "Failed." }, { status: e instanceof SellerSetupPendingError ? 200 : 500 }); }
}
export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Admin only." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === "status") await adminSetStoreStatus(String(body.id), body.status === "suspended" ? "suspended" : "active");
    else if (body.action === "subaccount") {
      const store = await getStoreBySlug(String(body.slug ?? ""));
      if (!store) throw new Error("Store not found.");
      const code = String(body.code ?? "").trim();
      if (code && !/^ACCT_[A-Za-z0-9]+$/.test(code)) throw new Error("Subaccount code should look like ACCT_xxxx.");
      await updateStore(store, { paystack_subaccount: code });
    } else throw new Error("Unknown action.");
    return NextResponse.json({ ok: true });
  } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Failed." }, { status: 400 }); }
}
