import { NextResponse } from "next/server";
import { sectionApiGate } from "@/lib/sections";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { isAdmin } from "@/lib/admin-auth";
import { getWallet, walletOwnerId, InsufficientBalanceError } from "@/lib/wallet";
import {
  smmStatus, listSmmServices, listSmmOrders, purchaseSmm, quoteSmm, refreshSmmOrder,
  refillSmmOrder, cancelSmmOrder, publicSmmService, publicSmmOrders, publicSmmOrderAsync, SmmError, smmServiceOrderable, SMM_COMPLETED_RECHECK_MS, sweepSmmStability,
} from "@/lib/smm";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { verifyTransactionPin, PinError } from "@/lib/transaction-pin";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" };

export async function GET() {
  const sectionGate = await sectionApiGate("boost"); if (sectionGate) return sectionGate;
  // Stability protection runs on real traffic (throttled to
  // 15 min inside): stuck orders auto-cancel/refund, weak
  // services auto-switch off. Never blocks the page on failure.
  await sweepSmmStability().catch(() => {});
  const st = await smmStatus();
  const customer = await getCurrentCustomer({ allowRefresh: true }).catch(() => null);
  const admin = await isAdmin().catch(() => false);
  // Hidden/off: no prices, no catalogue — just "not open".
  if (!st.enabled && !admin)
    return NextResponse.json({ enabled: false, signedIn: Boolean(customer) }, { headers: H });
  if (!customer && !admin)
    return NextResponse.json({ enabled: st.enabled, signedIn: false }, { headers: H });
  const services = (await listSmmServices(true))
    .filter((s) => st.settings.platforms[s.platform] !== false && smmServiceOrderable(s))
    .map((s) => publicSmmService(s, st.settings));
  let orders: Awaited<ReturnType<typeof publicSmmOrders>> = [];
  let balanceKobo: number | null = null;
  if (customer) {
    const ownerId = walletOwnerId(customer);
    if (ownerId) {
      const mine = await listSmmOrders(ownerId, 30);
      // Refresh a few in-flight orders on view (status polling).
      await Promise.all(mine.filter((x) => ["processing", "pending_review", "cancelling"].includes(x.status)
        || (x.status === "completed" && Date.now() - new Date(x.createdAt).getTime() < SMM_COMPLETED_RECHECK_MS)).slice(0, 3)
        .map((o) => refreshSmmOrder(o.reference, ownerId, 4000).catch(() => o)));
      orders = await publicSmmOrders(await listSmmOrders(ownerId, 30));
    }
    const wallet = await getWallet(walletOwnerId(customer), customer.email, { limit: 1 }).catch(() => null);
    balanceKobo = wallet?.balanceKobo ?? null;
  }
  return NextResponse.json(
    { enabled: st.enabled, adminPreview: admin && !st.enabled, signedIn: Boolean(customer), services, orders, balanceKobo },
    { headers: H }
  );
}

export async function POST(req: Request) {
  const sectionGate = await sectionApiGate("boost"); if (sectionGate) return sectionGate;
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in to buy Boost." }, { status: 401, headers: H });
  let b: any;
  try { b = await req.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400, headers: H }); }
  // Quotes fire while typing quantity, so they get a wider limit
  // than purchases/order actions.
  const isQuote = b?.kind === "quote";
  const isPoll = b?.kind === "poll";
  const wide = isQuote || isPoll;
  const blocked = enforceRateLimits([
    { key: `smm${wide ? "-quote" : ""}:ip:${clientIp(req)}`, rule: { limit: wide ? 240 : 30, windowMs: 15 * 60_000 } },
    { key: `smm${wide ? "-quote" : ""}:user:${customer.email}`, rule: { limit: wide ? 240 : 20, windowMs: 15 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  try {
    if (isQuote) {
      const admin = await isAdmin().catch(() => false);
      const q = await quoteSmm(String(b.serviceId ?? ""), Number(b.quantity), { adminPreview: admin });
      return NextResponse.json({ ok: true, priceKobo: q.priceKobo }, { headers: H });
    }
    const ownerId = walletOwnerId(customer) ?? undefined;
    if (isPoll) {
      // Live tracker polling: refresh in-flight orders from the
      // provider (status remains/start_count), return orders only.
      if (!ownerId) return NextResponse.json({ ok: true, orders: [] }, { headers: H });
      const mine = await listSmmOrders(ownerId, 30);
      await Promise.all(mine.filter((x) => ["processing", "pending_review", "pending", "cancelling"].includes(x.status)
        || (x.status === "completed" && Date.now() - new Date(x.createdAt).getTime() < SMM_COMPLETED_RECHECK_MS)).slice(0, 5)
        .map((o) => refreshSmmOrder(o.reference, ownerId, 4000).catch(() => o)));
      const orders = await publicSmmOrders(await listSmmOrders(ownerId, 30));
      const wallet = await getWallet(ownerId, customer.email, { limit: 1 }).catch(() => null);
      return NextResponse.json({ ok: true, orders, balanceKobo: wallet?.balanceKobo ?? null }, { headers: H });
    }
    if (b.kind === "refresh" || b.kind === "refill" || b.kind === "cancel") {
      const ref = String(b.reference ?? "");
      const order = b.kind === "refresh" ? await refreshSmmOrder(ref, ownerId)
        : b.kind === "refill" ? await refillSmmOrder(ref, ownerId)
        : await cancelSmmOrder(ref, ownerId);
      const wallet = ownerId ? await getWallet(ownerId, customer.email, { limit: 1 }).catch(() => null) : null;
      return NextResponse.json({ ok: true, order: await publicSmmOrderAsync(order), balanceKobo: wallet?.balanceKobo ?? null }, { headers: H });
    }
    await verifyTransactionPin(customer.id, b.pin);
    const order = await purchaseSmm(customer, {
      serviceId: String(b.serviceId ?? ""), link: String(b.link ?? ""),
      quantity: Number(b.quantity), idempotencyKey: String(b.idempotencyKey ?? ""),
      expectedPriceKobo: b.expectedPriceKobo == null ? undefined : Number(b.expectedPriceKobo),
    });
    const wallet = await getWallet(walletOwnerId(customer), customer.email, { limit: 1 }).catch(() => null);
    return NextResponse.json(
      { ok: ["processing", "completed"].includes(order.status), order: await publicSmmOrderAsync(order), balanceKobo: wallet?.balanceKobo ?? null },
      { status: order.status === "pending_review" ? 202 : order.status === "refunded" ? 402 : 200, headers: H }
    );
  } catch (e) {
    if (e instanceof InsufficientBalanceError)
      return NextResponse.json({ error: e.message, code: "INSUFFICIENT", balanceKobo: e.balanceKobo, requiredKobo: e.requiredKobo }, { status: 402, headers: H });
    if (e instanceof PinError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status, headers: H });
    if (e instanceof SmmError) return NextResponse.json({ error: e.message }, { status: e.status, headers: H });
    console.error("[smm] failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Something went wrong. If money left your wallet, contact support with your reference." }, { status: 500, headers: H });
  }
}
