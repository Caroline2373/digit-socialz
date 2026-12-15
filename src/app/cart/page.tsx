"use client";
import Link from "next/link";
import { formatNgn } from "@/lib/data";
import { useCart } from "@/components/CartProvider";
import { useCatalog } from "@/components/useCatalog";
import ProductTile from "@/components/ProductTile";
import { ArrowRightIcon, CartIcon } from "@/components/icons";

export default function CartPage() {
  const { lines, setQty, remove } = useCart();
  const { findVariant, loading } = useCatalog();
  const detailed = lines.map((l) => ({ ...l, found: findVariant(l.variantId) })).filter((l) => l.found);
  const total = detailed.reduce((s, l) => s + l.found!.variant.priceNgn * l.qty, 0);

  if (loading && lines.length > 0)
    return <div className="py-20 text-center text-sm text-zinc-500">Loading your cart…</div>;
  if (detailed.length === 0) return (
    <div className="mx-auto max-w-md py-20 text-center">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-zinc-100 text-zinc-500">
        <CartIcon className="h-7 w-7" />
      </span>
      <h1 className="mt-5 text-2xl font-bold tracking-tight text-zinc-950">Your cart is empty</h1>
      <p className="mt-2 text-sm text-zinc-500">Browse the catalog and pick a plan — delivery is instant after payment.</p>
      <Link href="/shop" className="btn-accent mt-6 px-6 py-3">Browse products <ArrowRightIcon className="h-4 w-4" /></Link>
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl py-10 sm:py-12">
      <p className="eyebrow">Cart</p>
      <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-zinc-950">Your cart</h1>
      <div className="card mt-6 divide-y divide-zinc-100 overflow-hidden">
        {detailed.map(({ variantId, qty, found }) => (
          <div key={variantId} className="flex items-center gap-4 p-4 sm:p-5">
            <ProductTile name={found!.product.name} size="sm" className="h-12 w-12" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-zinc-950">{found!.product.name}</p>
              <p className="text-sm text-zinc-500">{found!.variant.label} · Instant email delivery</p>
              <p className="mt-0.5 font-bold text-zinc-950">{formatNgn(found!.variant.priceNgn * qty)}</p>
            </div>
            <div className="flex items-center gap-1.5">
              <button aria-label="Decrease quantity"
                className="grid h-8 w-8 place-items-center rounded-lg border border-zinc-200 font-semibold text-zinc-700 transition hover:bg-zinc-50"
                onClick={() => setQty(variantId, qty - 1)}>−</button>
              <span className="w-6 text-center text-sm font-semibold">{qty}</span>
              <button aria-label="Increase quantity"
                className="grid h-8 w-8 place-items-center rounded-lg border border-zinc-200 font-semibold text-zinc-700 transition hover:bg-zinc-50"
                onClick={() => setQty(variantId, qty + 1)}>+</button>
            </div>
            <button className="text-lg leading-none text-zinc-300 transition hover:text-red-600"
              onClick={() => remove(variantId)} aria-label={`Remove ${found!.product.name}`}>×</button>
          </div>
        ))}
      </div>
      <div className="card mt-4 p-5 sm:p-6">
        <div className="flex justify-between text-sm text-zinc-600"><span>Subtotal</span><span>{formatNgn(total)}</span></div>
        <div className="mt-1.5 flex justify-between text-sm text-zinc-600">
          <span>Delivery</span><span className="font-semibold text-emerald-700">Free · instant to your email</span>
        </div>
        <div className="mt-3.5 flex justify-between border-t border-zinc-100 pt-3.5 text-lg font-bold text-zinc-950">
          <span>Total</span><span>{formatNgn(total)}</span>
        </div>
        <Link href="/checkout" className="btn-accent mt-5 w-full py-3">
          Proceed to checkout <ArrowRightIcon className="h-4 w-4" />
        </Link>
        <Link href="/shop" className="mt-3.5 block text-center text-sm font-semibold text-emerald-700">Continue shopping</Link>
      </div>
    </div>
  );
}
