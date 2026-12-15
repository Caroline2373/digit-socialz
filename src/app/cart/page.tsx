"use client";
import Link from "next/link";
import { formatNgn } from "@/lib/data";
import { useCart } from "@/components/CartProvider";
import { useCatalog } from "@/components/useCatalog";
import ProductTile from "@/components/ProductTile";
import { ArrowRightIcon, BagIcon, BoltIcon, XIcon } from "@/components/icons";

export default function CartPage() {
  const { lines, setQty, remove } = useCart();
  const { findVariant, loading } = useCatalog();
  const detailed = lines
    .map((l) => ({ ...l, found: findVariant(l.variantId) }))
    .filter((l) => l.found);
  const total = detailed.reduce(
    (s, l) => s + l.found!.variant.priceNgn * l.qty,
    0,
  );

  if (loading && lines.length > 0)
    return (
      <div className="mx-auto max-w-3xl pt-8" aria-label="Loading your bag">
        <div className="skeleton h-9 w-44" />
        <div className="skeleton mt-6 h-28 rounded-[16px]" />
        <div className="skeleton mt-3 h-44 rounded-[16px]" />
      </div>
    );

  if (detailed.length === 0)
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-[16px] border border-[#2A2320] bg-[#161211] text-[#F97316]">
          <BagIcon className="h-7 w-7" />
        </span>
        <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-[#F7F2EE]">
          Your bag is empty
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#B8ABA3]">
          Browse the catalogue and pick a plan — delivery is instant after
          payment.
        </p>
        <Link href="/shop" className="btn-primary mt-6 rounded-[12px] px-6 py-3 shadow-none [background:#F97316] hover:[background:#EA580C] active:scale-[.98]">
          Browse products <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-3xl pt-6 sm:pt-8">
      <h1 className="section-title font-display text-[28px] font-bold tracking-tight text-[#F7F2EE] sm:text-4xl">
        Your bag{" "}
        <span className="text-lg font-bold text-[#B8ABA3]">
          ({detailed.reduce((s, l) => s + l.qty, 0)} item
          {detailed.reduce((s, l) => s + l.qty, 0) === 1 ? "" : "s"})
        </span>
      </h1>

      <div className="card mt-5 divide-y divide-[#2A2320] rounded-[16px] border-[#2A2320] [background:#161211] shadow-none">
        {detailed.map(({ variantId, qty, found }) => (
          <div
            key={variantId}
            className="flex items-center gap-3.5 p-4 sm:p-5"
          >
            <ProductTile
              name={found!.product.name}
              size="sm"
              className="h-12 w-12 rounded-[12px]"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-[#F7F2EE]">
                {found!.product.name}
              </p>
              <p className="flex flex-wrap items-center gap-1 text-[13px] text-[#B8ABA3]">
                {found!.variant.label} ·{" "}
                <BoltIcon className="h-3 w-3 text-[#34D399]" /> Instant delivery
              </p>
              <p className="money mt-0.5 font-extrabold text-[#F7F2EE]">
                {formatNgn(found!.variant.priceNgn * qty)}
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-[12px] border border-[#2A2320] bg-[#0B0908] p-1">
              <button
                aria-label={`Decrease quantity of ${found!.product.name}`}
                className="grid h-9 w-9 place-items-center rounded-[8px] font-bold text-[#F7F2EE] hover:bg-[#1E1917] active:scale-[.98]"
                onClick={() => setQty(variantId, qty - 1)}
              >
                −
              </button>
              <span
                className="money w-5 text-center text-sm font-extrabold text-[#F7F2EE]"
                aria-label={`Quantity ${qty}`}
              >
                {qty}
              </span>
              <button
                aria-label={`Increase quantity of ${found!.product.name}`}
                className="grid h-9 w-9 place-items-center rounded-[8px] font-bold text-[#F7F2EE] hover:bg-[#1E1917] active:scale-[.98]"
                onClick={() => setQty(variantId, qty + 1)}
              >
                +
              </button>
            </div>
            <button
              className="grid h-11 w-11 shrink-0 place-items-center rounded-[12px] text-[#B8ABA3] hover:bg-[#1E1917] hover:text-[#F87171] active:scale-[.98]"
              onClick={() => remove(variantId)}
              aria-label={`Remove ${found!.product.name}`}
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      <div className="card mt-3.5 rounded-[16px] border-[#2A2320] [background:#161211] p-5 shadow-none sm:p-6">
        <div className="flex justify-between text-sm text-[#B8ABA3]">
          <span>Subtotal</span>
          <span className="money font-semibold text-[#F7F2EE]">
            {formatNgn(total)}
          </span>
        </div>
        <div className="mt-2 flex justify-between gap-3 text-sm text-[#B8ABA3]">
          <span>Delivery</span>
          <span className="inline-flex items-center gap-1 text-right font-bold text-[#34D399]">
            <BoltIcon className="h-3.5 w-3.5" /> Free · instant to your email
          </span>
        </div>
        <div className="mt-4 flex justify-between border-t border-[#2A2320] pt-4 text-lg font-extrabold text-[#F7F2EE]">
          <span>Total</span>
          <span className="money">{formatNgn(total)}</span>
        </div>
        <Link
          href="/checkout"
          className="btn-primary mt-5 w-full rounded-[12px] py-3.5 text-[15px] shadow-none [background:#F97316] hover:[background:#EA580C] active:scale-[.98]"
        >
          Proceed to checkout <ArrowRightIcon className="h-4 w-4" />
        </Link>
        <Link
          href="/shop"
          className="mt-2 flex min-h-11 items-center justify-center text-center text-sm font-bold text-[#F97316] hover:text-[#FDBA74]"
        >
          Continue shopping
        </Link>
      </div>
    </div>
  );
}
