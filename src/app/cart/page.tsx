"use client";
import Link from "next/link";
import { formatNgn } from "@/lib/data";
import { useCart } from "@/components/CartProvider";
import { useCatalog } from "@/components/useCatalog";
import ProductLogo from "@/components/ProductLogo";
import { ArrowRightIcon, BagIcon, XIcon } from "@/components/icons";

export default function CartPage() {
  const { lines, setQty, remove } = useCart();
  const { findVariant, loading, stock } = useCatalog();
  const detailed = lines
    .map((l) => ({ ...l, found: findVariant(l.variantId) }))
    .filter((l) => l.found);
  const total = detailed.reduce(
    (s, l) => s + l.found!.variant.priceNgn * l.qty,
    0,
  );
  const unavailableCount = loading ? 0 : lines.length - detailed.length;

  if (loading && lines.length > 0)
    return (
      <div className="skeleton-enter mx-auto max-w-3xl pt-8" role="status" aria-busy="true" aria-label="Loading your bag">
        <div className="skeleton h-9 w-44" />
        <div className="skeleton mt-6 h-28 rounded-[24px]" />
        <div className="skeleton mt-3 h-44 rounded-[24px]" />
      </div>
    );

  if (detailed.length === 0)
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-full border border-accent/25 bg-accent/10 text-accent">
          <BagIcon className="h-7 w-7" />
        </span>
        <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-cream">
          Your bag is empty
        </h1>
        <Link href="/shop" className="btn-primary mt-6 rounded-lg px-6 py-3 bg-accent hover:bg-accent-strong active:scale-[.98]">
          Browse products <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-3xl pt-6 sm:pt-8">
      <h1 className="section-title font-display text-2xl font-bold tracking-tight text-cream sm:text-[32px]">
        Your bag{" "}
        <span className="text-lg font-bold text-muted">
          ({detailed.reduce((s, l) => s + l.qty, 0)} item
          {detailed.reduce((s, l) => s + l.qty, 0) === 1 ? "" : "s"})
        </span>
      </h1>

      {unavailableCount > 0 && (
        <p role="status" className="mt-4 rounded-lg border border-pending/30 bg-pending/10 px-4 py-3 text-sm font-semibold text-cream">
          {unavailableCount} item{unavailableCount === 1 ? " is" : "s are"} no longer available and {unavailableCount === 1 ? "was" : "were"} removed from your total.
        </p>
      )}
      {detailed.some((l) => l.qty > (stock[l.variantId] ?? l.qty)) && (
        <p role="alert" className="mt-4 rounded-lg border border-error/30 bg-error/10 px-4 py-3 text-sm font-semibold text-cream">One item is above available stock. Reduce its quantity before checkout.</p>
      )}
      <div className="card mt-5 divide-y divide-line rounded-[24px] border-line bg-surface shadow-none">
        {detailed.map(({ variantId, qty, found }) => (
          <div
            key={variantId}
            className="flex items-center gap-3.5 p-4 sm:p-5"
          >
            <ProductLogo
              name={found!.product.name}
              logoUrl={found!.product.logoUrl}
              size="sm"
              className="h-12 w-12"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-cream">
                {found!.product.name}
              </p>
              <p className="text-xs text-muted">{found!.variant.label}</p>
              <p className="money mt-0.5 font-extrabold text-cream">
                {formatNgn(found!.variant.priceNgn * qty)}
                {qty > 1 && <span className="ml-1.5 text-xs font-semibold text-muted">({formatNgn(found!.variant.priceNgn)} each)</span>}
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-line bg-base p-1">
              <button
                aria-label={`Decrease quantity of ${found!.product.name}`}
                className="grid h-11 w-11 place-items-center rounded-sm font-bold text-cream hover:bg-raised active:scale-[.98]"
                onClick={() => setQty(variantId, qty - 1)}
              >
                −
              </button>
              <span
                className="money w-5 text-center text-sm font-extrabold text-cream"
                aria-label={`Quantity ${qty}`}
              >
                {qty}
              </span>
              <button
                aria-label={`Increase quantity of ${found!.product.name}`}
                disabled={qty >= (stock[variantId] ?? qty)}
                title={qty >= (stock[variantId] ?? qty) ? "Only " + (stock[variantId] ?? qty) + " in stock" : undefined}
                className="grid h-11 w-11 place-items-center rounded-sm font-bold text-cream hover:bg-raised active:scale-[.98] disabled:opacity-40"
                onClick={() => setQty(variantId, Math.min(qty + 1, stock[variantId] ?? qty + 1))}
              >
                +
              </button>
            </div>
            <button
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-raised hover:text-error active:scale-[.98]"
              onClick={() => remove(variantId)}
              aria-label={`Remove ${found!.product.name}`}
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      <div className="card ux-sticky-bar mt-3.5 rounded-[24px] border-line bg-surface p-5 shadow-pop sm:p-6">
        <div className="flex justify-between text-sm text-muted">
          <span>Subtotal</span>
          <span className="money font-semibold text-cream">
            {formatNgn(total)}
          </span>
        </div>
        <div className="mt-2 flex justify-between gap-3 text-sm text-muted">
          <span>Delivery</span>
          <span className="inline-flex items-center gap-1 text-right font-bold text-success">
            Free · by email automatically after payment
          </span>
        </div>
        <div className="mt-4 flex justify-between border-t border-line pt-4 text-lg font-extrabold text-cream">
          <span>Total</span>
          <span className="money">{formatNgn(total)}</span>
        </div>
        <Link
          href="/checkout"
          className="btn-primary mt-5 w-full rounded-lg py-3.5 text-sm bg-accent hover:bg-accent-strong active:scale-[.98]"
        >
          Proceed to checkout <ArrowRightIcon className="h-4 w-4" />
        </Link>
        <Link
          href="/shop"
          className="mt-2 flex min-h-11 items-center justify-center text-center text-sm font-bold text-accent hover:text-accent-strong"
        >
          Continue shopping
        </Link>
      </div>
    </div>
  );
}
