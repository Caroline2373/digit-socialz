import { after, NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { getWallet, walletOwnerId, InsufficientBalanceError, WalletSetupPendingError } from "@/lib/wallet";
import { DISCOS, getVtuCatalog, listVtuTxns, NETWORKS, pollPendingVtu, purchaseVtu, resolveStalePendingVtu, VtuError, vtuMockMode, vtuPurchasesOpen } from "@/lib/vtu";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" };
export async function GET() {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in to use services." }, { status: 401, headers: H });
  /* Refreshing services re-checks own pending orders with the
     provider right away (rate-limited to one requery per 15s per
     reference); definite failures refund automatically. The page
     auto-polls this every 20s while anything is pending, so a
     delivered order flips to Successful without manual refresh. */
  await resolveStalePendingVtu({ ownerId: walletOwnerId(customer) ?? undefined, limit: 3, minAgeMs: 0, rateMs: 15_000 }).catch(() => []);
  const [{ plans, settings, setupPending }, wallet, history] = await Promise.all([
    getVtuCatalog(), getWallet(walletOwnerId(customer), customer.email, { limit: 1 }),
    listVtuTxns(walletOwnerId(customer) ?? undefined, 20),
  ]);
  return NextResponse.json({
    plans: plans.filter(p => p.active).map(({ costKobo, providerCode, ...p }) => p),
    settings, networks: NETWORKS, discos: DISCOS,
    balanceKobo: wallet.balanceKobo, walletSetupPending: wallet.setupPending,
    setupPending, purchasesOpen: vtuPurchasesOpen(), demo: vtuMockMode(),
    transactions: history.txns,
  }, { headers: H });
}
export async function POST(req: Request) {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in to buy." }, { status: 401, headers: H });
  const blocked = enforceRateLimits([
    { key: `vtu:ip:${clientIp(req)}`, rule: { limit: 30, windowMs: 15 * 60_000 } },
    { key: `vtu:user:${customer.email}`, rule: { limit: 20, windowMs: 15 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  try {
    const txn = await purchaseVtu(customer, await req.json());
    /* Provider still processing: keep requerying in the background
       (15s/30s/60s/120s backoff, via waitUntil) so the status
       resolves even if the customer closes the page. */
    if (txn.status === "pending_review") after(() => pollPendingVtu(txn.reference));
    const wallet = await getWallet(walletOwnerId(customer), customer.email, { limit: 1 }).catch(() => null);
    return NextResponse.json({ ok: txn.status === "successful", transaction: txn, balanceKobo: wallet?.balanceKobo ?? null },
      { status: txn.status === "successful" ? 200 : txn.status === "pending_review" ? 202 : 402, headers: H });
  } catch (e) {
    if (e instanceof InsufficientBalanceError)
      return NextResponse.json({ error: e.message, code: "INSUFFICIENT", balanceKobo: e.balanceKobo, requiredKobo: e.requiredKobo }, { status: 402, headers: H });
    if (e instanceof WalletSetupPendingError || e instanceof VtuError)
      return NextResponse.json({ error: e.message }, { status: e instanceof VtuError ? e.status : 503, headers: H });
    console.error("[vtu] purchase failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Something went wrong. If money left your wallet, contact support with your reference." }, { status: 500, headers: H });
  }
}
