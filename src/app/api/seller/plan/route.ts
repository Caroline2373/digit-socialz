import { NextResponse } from "next/server";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { applyPlanPayment, getStoreForOwner, PLAN_PRICES_KOBO, planPaymentRef, SellerSetupPendingError } from "@/lib/seller-stores";
import { debitWallet, InsufficientBalanceError } from "@/lib/wallet";
import { cleanEnv } from "@/lib/supabase";
import { verifyTransactionPin, PinError } from "@/lib/transaction-pin";
export const dynamic = "force-dynamic";

/** Upgrade via wallet (instant) or Paystack test checkout. Plan
 * activates only after verified payment; expiry downgrades to Free
 * without deleting products/data. */
export async function POST(req: Request) {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const plan = body.plan === "premium" ? "premium" : body.plan === "pro" ? "pro" : null;
  if (!plan) return NextResponse.json({ error: "Choose Pro or Premium." }, { status: 400 });
  try {
    const store = await getStoreForOwner(customer.id);
    if (!store) throw new Error("Create your store first.");
    if (store.status !== "active") throw new Error("Plans open after admin approves your store.");
    const amountKobo = PLAN_PRICES_KOBO[plan];
    if (body.expectedAmountKobo != null && Math.round(Number(body.expectedAmountKobo)) !== amountKobo)
      return NextResponse.json({ error: "The plan price changed. Refresh and review it — nothing was charged." }, { status: 409 });
    await verifyTransactionPin(customer.id, body.pin);
    const ref = planPaymentRef();
    if (body.method === "paystack") {
      const key = cleanEnv(process.env.PAYSTACK_SECRET_KEY);
      if (!key) throw new Error("Card payment is not configured yet. Pay from your wallet instead.");
      const origin = new URL(req.url).origin;
      const res = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST", signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email: customer.email, amount: amountKobo, currency: "NGN",
          reference: ref, callback_url: `${origin}/account/store?planRef=${ref}&plan=${plan}`,
          metadata: { purpose: "seller_plan", store_id: store.id, plan } }),
      });
      const json = await res.json().catch(() => ({}));
      if (!json.status) throw new Error(json.message || "Payment could not start.");
      return NextResponse.json({ authorizationUrl: json.data.authorization_url, reference: ref });
    }
    // Wallet: debit first (idempotent by ref), then activate.
    await debitWallet({ ownerId: customer.id, email: customer.email, amountKobo,
      reference: ref, type: "payment", description: `Store Builder ${plan} plan (30 days)` });
    const updated = await applyPlanPayment(store, plan, "wallet", ref);
    return NextResponse.json({ store: updated });
  } catch (e) {
    if (e instanceof PinError)
      return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    if (e instanceof InsufficientBalanceError)
      return NextResponse.json({ error: "Wallet balance is too low. Top up your wallet first." }, { status: 402 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Upgrade failed.",
      ...(e instanceof SellerSetupPendingError ? { setupPending: true } : {}) },
      { status: e instanceof SellerSetupPendingError ? 503 : 400 });
  }
}

/** Confirm a Paystack plan payment after redirect/webhook. */
export async function GET(req: Request) {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const url = new URL(req.url);
  const ref = url.searchParams.get("ref") ?? "";
  const plan = url.searchParams.get("plan") === "premium" ? "premium" : "pro";
  const key = cleanEnv(process.env.PAYSTACK_SECRET_KEY);
  if (!key || !ref.startsWith("splan_")) return NextResponse.json({ paid: false });
  try {
    const store = await getStoreForOwner(customer.id);
    if (!store) return NextResponse.json({ paid: false });
    const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`,
      { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
    const json = await res.json().catch(() => ({}));
    const d = json.data;
    if (!json.status || d?.status !== "success" || Number(d.amount) !== PLAN_PRICES_KOBO[plan] || d.currency !== "NGN")
      return NextResponse.json({ paid: false });
    const updated = await applyPlanPayment(store, plan, "paystack", ref);
    return NextResponse.json({ paid: true, store: updated });
  } catch { return NextResponse.json({ paid: false }); }
}
