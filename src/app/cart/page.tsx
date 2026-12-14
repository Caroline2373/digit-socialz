"use client";
import Link from "next/link";
import { formatNgn } from "@/lib/data";
import { useCart } from "@/components/CartProvider";
import { useCatalog } from "@/components/useCatalog";

export default function CartPage() {
  const { lines, setQty, remove } = useCart();
  const { findVariant, loading } = useCatalog();
  const detailed = lines.map((l) => ({ ...l, found: findVariant(l.variantId) })).filter((l) => l.found);
  const total = detailed.reduce((s, l) => s + l.found!.variant.priceNgn * l.qty, 0);

  if (loading && lines.length > 0) return <div className="py-16 text-center text-white/60">Loading your cart…</div>;
  if (detailed.length === 0) return (
    <div className="py-16 text-center">
      <p className="text-6xl">🛒</p>
      <h1 className="mt-4 text-2xl font-extrabold">Your cart is empty</h1>
      <p className="mt-2 text-white/60">Premium accounts are one click away.</p>
      <Link href="/shop" className="btn-primary mt-6">Browse Products →</Link>
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl py-10">
      <h1 className="text-3xl font-extrabold">Your cart</h1>
      <div className="mt-6 space-y-3">
        {detailed.map(({ variantId, qty, found }) => (
          <div key={variantId} className="card flex items-center gap-4 p-4">
            <span className={`grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br text-3xl ${found!.product.gradient}`}>{found!.product.emoji}</span>
            <div className="min-w-0 flex-1">
              <p className="font-bold">{found!.product.name}</p>
              <p className="text-sm text-white/55">{found!.variant.label} · ⚡ Instant email delivery</p>
              <p className="font-extrabold text-emerald-300">{formatNgn(found!.variant.priceNgn * qty)}</p>
            </div>
            <div className="flex items-center gap-2">
              <button className="h-8 w-8 rounded-lg bg-white/10 font-bold" onClick={() => setQty(variantId, qty - 1)}>−</button>
              <span className="w-5 text-center font-bold">{qty}</span>
              <button className="h-8 w-8 rounded-lg bg-white/10 font-bold" onClick={() => setQty(variantId, qty + 1)}>+</button>
            </div>
            <button className="text-white/40 hover:text-red-300" onClick={() => remove(variantId)} aria-label="Remove">✕</button>
          </div>
        ))}
      </div>
      <div className="card mt-6 p-5">
        <div className="flex justify-between text-white/65"><span>Subtotal</span><span>{formatNgn(total)}</span></div>
        <div className="mt-1 flex justify-between text-white/65"><span>Delivery</span><span className="font-semibold text-emerald-300">FREE · Instant to your email ⚡</span></div>
        <div className="mt-3 flex justify-between border-t border-white/10 pt-3 text-lg font-extrabold"><span>Total</span><span>{formatNgn(total)}</span></div>
        <Link href="/checkout" className="btn-primary mt-5 w-full py-3.5 text-base">Proceed to Checkout →</Link>
        <Link href="/shop" className="mt-3 block text-center text-sm font-semibold text-violet-300">Continue shopping</Link>
      </div>
    </div>
  );
}
