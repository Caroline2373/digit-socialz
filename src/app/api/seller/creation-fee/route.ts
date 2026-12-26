import { NextResponse } from "next/server";
import { sectionApiGate } from "@/lib/sections";
import { getCurrentCustomer } from "@/lib/customer-auth";
import {
  applyCreationFee, CREATION_FEE_KOBO, creationFeeRef, creationFeeSettled,
  getStoreForOwner, ownerSellerStore, SellerSetupPendingError,
} from "@/lib/seller-stores";
import { debitWallet, InsufficientBalanceError } from "@/lib/wallet";
import { cleanEnv } from "@/lib/supabase";
import { verifyTransactionPin, PinError } from "@/lib/transaction-pin";
import { assertPaystackMode, parsePaystackMetadata, paystackDomainOk } from "@/lib/payments";
export const dynamic = "force-dynamic";

/** One-time ₦1,000 store creation fee, before approval/opening.
 * Wallet or Paystack (test mode until launch), PIN required.
 * Existing approved stores are grandfathered — never charged. */
export async function POST(req: Request) {
  const sectionGate = await sectionApiGate("seller"); if (sectionGate) return sectionGate;
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  if (body.action === "confirm") return confirm(customer, body);
  try {
    const store = await getStoreForOwner(customer.id);
    if (!store) throw new Error("Submit your store application first.");
    if (creationFeeSettled(store))
      return NextResponse.json({ paid: true, grandfathered: store.creationFeeGrandfathered, store: ownerSellerStore(store) });
    if (body.expectedAmountKobo != null && Math.round(Number(body.expectedAmountKobo)) !== CREATION_FEE_KOBO)
      return NextResponse.json({ error: "The creation fee changed. Refresh and review it — nothing was charged." }, { status: 409 });
    await verifyTransactionPin(customer.id, body.pin);
    const ref = creationFeeRef();
    if (body.method === "paystack") {
      const key = cleanEnv(process.env.PAYSTACK_SECRET_KEY);
      if (!key) throw new Error("Card payment is not configured yet. Pay from your wallet instead.");
      assertPaystackMode();
      const origin = new URL(req.url).origin;
      const res = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST", signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email: customer.email, amount: CREATION_FEE_KOBO, currency: "NGN",
          reference: ref, callback_url: `${origin}/account/store?creationRef=${ref}`,
          metadata: { purpose: "seller_creation", store_id: store.id, owner_id: customer.id } }),
      });
      const json = await res.json().catch(() => ({}));
      if (!json.status) throw new Error(json.message || "Payment could not start.");
      return NextResponse.json({ authorizationUrl: json.data.authorization_url, reference: ref });
    }
    await debitWallet({ ownerId: customer.id, email: customer.email, amountKobo: CREATION_FEE_KOBO,
      reference: ref, type: "payment", description: "Store creation fee (one-time)" });
    try {
      const updated = await applyCreationFee(store, "wallet", ref);
      return NextResponse.json({ paid: true, store: ownerSellerStore(updated) });
    } catch (e) {
      // Wallet debited but recording failed (e.g. SQL not run):
      // refund immediately so money is never taken unrecorded.
      const { creditWallet } = await import("@/lib/wallet");
      await creditWallet({ ownerId: customer.id, email: customer.email, amountKobo: CREATION_FEE_KOBO,
        reference: `${ref}_refund`, type: "refund", description: "Store creation fee refund — payment could not be recorded" }).catch(() => {});
      throw e;
    }
  } catch (e) {
    if (e instanceof PinError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
    if (e instanceof InsufficientBalanceError)
      return NextResponse.json({ error: "Wallet balance is too low. Top up your wallet first." }, { status: 402 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Payment failed.",
      ...(e instanceof SellerSetupPendingError ? { setupPending: true } : {}) },
      { status: e instanceof SellerSetupPendingError ? 503 : 400 });
  }
}

async function confirm(customer: { id: string; email: string }, body: any) {
  const ref = String(body.ref ?? "");
  const key = cleanEnv(process.env.PAYSTACK_SECRET_KEY);
  if (!key || !ref.startsWith("sfee_")) return NextResponse.json({ paid: false });
  try {
    assertPaystackMode();
    const store = await getStoreForOwner(customer.id);
    if (!store) return NextResponse.json({ paid: false });
    if (creationFeeSettled(store)) return NextResponse.json({ paid: true, store: ownerSellerStore(store) });
    const res = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(ref)}`,
      { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
    const json = await res.json().catch(() => ({}));
    const d = json.data; const meta = parsePaystackMetadata(d?.metadata);
    const emailOk = !d?.customer?.email || String(d.customer.email).toLowerCase() === customer.email.toLowerCase();
    if (!json.status || d?.status !== "success" || d.reference !== ref
        || Number(d.amount) !== CREATION_FEE_KOBO || d.currency !== "NGN"
        || !paystackDomainOk(d) || !emailOk || meta.purpose !== "seller_creation"
        || meta.store_id !== store.id
        || (meta.owner_id !== undefined && meta.owner_id !== customer.id))
      return NextResponse.json({ paid: false });
    const updated = await applyCreationFee(store, "paystack", ref);
    return NextResponse.json({ paid: true, store: ownerSellerStore(updated) });
  } catch { return NextResponse.json({ paid: false }); }
}
