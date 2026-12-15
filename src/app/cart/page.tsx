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
        <div className="skeleton mt-6 h-28 rounded-xl" />
        <div className="skeleton mt-3 h-44 rounded-xl" />
      </div>
    );

  if (detailed.length === 0)
    return (
      <div className="mx-auto max-w-md py-20 text-center">
        <span className="mx-auto grid h-16 w-16 place-items-center rounded-lg bg-flame-500/12 text-flame-400 border border-flame-500/20">
          <BagIcon className="h-7 w-7" />
        </span>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-white">
          Your bag is empty
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-500">
          Browse the catalogue and pick a plan — delivery is instant after
          payment.
        </p>
        <Link href="/shop" className="btn-primary mt-6 px-6 py-3">
          Browse products <ArrowRightIcon className="h-4 w-4" />
        </Link>
      </div>
    );

  return (
    <div className="mx-auto max-w-3xl pt-6 sm:pt-8">
      <h1 className="text-[28px] font-extrabold tracking-tight text-white sm:text-4xl">
        Your bag{" "}
        <span className="text-lg font-bold text-zinc-500">
          ({detailed.reduce((s, l) => s + l.qty, 0)} item
          {detailed.reduce((s, l) => s + l.qty, 0) === 1 ? "" : "s"})
        </span>
      </h1>

      <div className="card mt-5 divide-y divide-white/[.06]">
        {detailed.map(({ variantId, qty, found }) => (
          <div
            key={variantId}
            className="flex items-center gap-3.5 p-4 transition hover:bg-white/[.02] sm:p-5"
          >
            <ProductTile
              name={found!.product.name}
              size="sm"
              className="h-12 w-12 rounded-2xl"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-white">
                {found!.product.name}
              </p>
              <p className="flex items-center gap-1 text-[13px] text-zinc-500">
                {found!.variant.label} ·{" "}
                <BoltIcon className="h-3 w-3 text-flame-400" /> Instant delivery
              </p>
              <p className="mt-0.5 font-extrabold text-white">
                {formatNgn(found!.variant.priceNgn * qty)}
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg border border-white/[.08] bg-white/[.03] p-1">
              <button
                aria-label={`Decrease quantity of ${found!.product.name}`}
                className="grid h-9 w-9 place-items-center rounded-lg font-bold text-zinc-300 transition hover:bg-white/[.08] "
                onClick={() => setQty(variantId, qty - 1)}
              >
                −
              </button>
              <span
                className="w-5 text-center text-sm font-extrabold text-white"
                aria-label={`Quantity ${qty}`}
              >
                {qty}
              </span>
              <button
                aria-label={`Increase quantity of ${found!.product.name}`}
                className="grid h-9 w-9 place-items-center rounded-lg font-bold text-zinc-300 transition hover:bg-white/[.08] "
                onClick={() => setQty(variantId, qty + 1)}
              >
                +
              </button>
            </div>
            <button
              className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-zinc-400 transition hover:bg-red-500/10 hover:text-red-400 "
              onClick={() => remove(variantId)}
              aria-label={`Remove ${found!.product.name}`}
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      <div className="card mt-3.5 p-5 sm:p-6">
        <div className="flex justify-between text-sm text-zinc-400">
          <span>Subtotal</span>
          <span className="font-semibold text-zinc-200">
            {formatNgn(total)}
          </span>
        </div>
        <div className="mt-2 flex justify-between text-sm text-zinc-400">
          <span>Delivery</span>
          <span className="inline-flex items-center gap-1 font-bold text-flame-300">
            <BoltIcon className="h-3.5 w-3.5" /> Free · instant to your email
          </span>
        </div>
        <div className="mt-4 flex justify-between border-t border-white/[.07] pt-4 text-lg font-extrabold text-white">
          <span>Total</span>
          <span>{formatNgn(total)}</span>
        </div>
        <Link
          href="/checkout"
          className="btn-primary mt-5 w-full py-3.5 text-[15px]"
        >
          Proceed to checkout <ArrowRightIcon className="h-4 w-4" />
        </Link>
        <Link
          href="/shop"
          className="mt-2 flex min-h-11 items-center justify-center text-center text-sm font-bold text-flame-400 transition hover:text-flame-300"
        >
          Continue shopping
        </Link>
      </div>
    </div>
  );
}
