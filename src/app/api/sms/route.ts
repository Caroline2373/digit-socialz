import { NextResponse } from "next/server";
import { sectionApiGate } from "@/lib/sections";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { isAdmin } from "@/lib/admin-auth";
import { getWallet, walletOwnerId, InsufficientBalanceError } from "@/lib/wallet";
import { smsStatus, searchSmsOptions, listSmsCountries, listSmsOrders, purchaseSms, refreshSmsOrder, cancelSmsOrder, publicSmsOption, publicSmsOrder, SmsError } from "@/lib/sms-verification";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { verifyTransactionPin, PinError } from "@/lib/transaction-pin";
export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" };

export async function GET(req: Request) {
  const gate = await sectionApiGate("sms"); if (gate) return gate;
  const st = await smsStatus();
  const customer = await getCurrentCustomer({ allowRefresh: true }).catch(() => null);
  const admin = await isAdmin().catch(() => false);
  if (!st.enabled && !admin) return NextResponse.json({ enabled: false, signedIn: Boolean(customer) }, { headers: H });
  if (!customer && !admin) return NextResponse.json({ enabled: st.enabled, signedIn: false }, { headers: H });
  const sp = new URL(req.url).searchParams;
  const [found, countries] = await Promise.all([
    searchSmsOptions({ country: sp.get("country") ?? "", q: sp.get("q") ?? "", limit: 1000 }).catch(() => []),
    listSmsCountries().catch(() => []),
  ]);
  const options = found.map((o) => publicSmsOption(o, st.settings));
  let orders: any[] = []; let balanceKobo: number | null = null;
  if (customer) {
    const ownerId = walletOwnerId(customer);
    if (ownerId) {
      const mine = await listSmsOrders(ownerId, 30).catch(() => []);
      await Promise.all(mine.filter((x) => ["pending", "waiting_code", "cancelling"].includes(x.status)).slice(0, 5)
        .map((o) => refreshSmsOrder(o.reference, ownerId).catch(() => o)));
      orders = (await listSmsOrders(ownerId, 30).catch(() => [])).map(publicSmsOrder);
    }
    const wallet = await getWallet(walletOwnerId(customer), customer.email, { limit: 1 }).catch(() => null);
    balanceKobo = wallet?.balanceKobo ?? null;
  }
  return NextResponse.json({ enabled: st.enabled, adminPreview: admin && !st.enabled, signedIn: Boolean(customer), options, countries, orders, balanceKobo }, { headers: H });
}

export async function POST(req: Request) {
  const gate = await sectionApiGate("sms"); if (gate) return gate;
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in to buy an SMS verification number." }, { status: 401, headers: H });
  let b: any; try { b = await req.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400, headers: H }); }
  const wide = b?.kind === "poll";
  const blocked = enforceRateLimits([
    { key: `sms${wide ? "-poll" : ""}:ip:${clientIp(req)}`, rule: { limit: wide ? 240 : 30, windowMs: 15 * 60_000 } },
    { key: `sms${wide ? "-poll" : ""}:user:${customer.email}`, rule: { limit: wide ? 240 : 20, windowMs: 15 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked);
  try {
    const ownerId = walletOwnerId(customer) ?? undefined;
    if (b.kind === "poll" || b.kind === "refresh" || b.kind === "cancel") {
      if (!ownerId) return NextResponse.json({ ok: true, orders: [] }, { headers: H });
      if (b.kind === "cancel") await cancelSmsOrder(String(b.reference ?? ""), ownerId);
      else if (b.kind === "refresh") await refreshSmsOrder(String(b.reference ?? ""), ownerId);
      else {
        const mine = await listSmsOrders(ownerId, 30);
        await Promise.all(mine.filter((x) => ["pending", "waiting_code", "cancelling"].includes(x.status)).slice(0, 5)
          .map((o) => refreshSmsOrder(o.reference, ownerId).catch(() => o)));
      }
      const orders = (await listSmsOrders(ownerId, 30)).map(publicSmsOrder);
      const wallet = await getWallet(ownerId, customer.email, { limit: 1 }).catch(() => null);
      return NextResponse.json({ ok: true, orders, balanceKobo: wallet?.balanceKobo ?? null }, { headers: H });
    }
    await verifyTransactionPin(customer.id, b.pin);
    const admin = await isAdmin().catch(() => false);
    const order = await purchaseSms(customer, {
      optionKey: String(b.optionKey ?? ""), idempotencyKey: String(b.idempotencyKey ?? ""),
      expectedPriceKobo: b.expectedPriceKobo == null ? undefined : Number(b.expectedPriceKobo),
      adminPreview: admin,
    });
    const wallet = await getWallet(walletOwnerId(customer), customer.email, { limit: 1 }).catch(() => null);
    return NextResponse.json({ ok: ["waiting_code", "completed"].includes(order.status), order: publicSmsOrder(order), balanceKobo: wallet?.balanceKobo ?? null },
      { status: order.status === "pending_review" ? 202 : order.status === "refunded" ? 402 : 200, headers: H });
  } catch (e) {
    if (e instanceof InsufficientBalanceError) return NextResponse.json({ error: e.message, code: "INSUFFICIENT", balanceKobo: e.balanceKobo, requiredKobo: e.requiredKobo }, { status: 402, headers: H });
    if (e instanceof PinError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status, headers: H });
    if (e instanceof SmsError) return NextResponse.json({ error: e.message }, { status: e.status, headers: H });
    console.error("[sms] failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Something went wrong. If money left your wallet, contact support with your reference." }, { status: 500, headers: H });
  }
}
