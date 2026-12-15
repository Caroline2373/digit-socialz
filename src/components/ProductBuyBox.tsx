"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/lib/types";
import { formatNgn } from "@/lib/data";
import { useCart } from "./CartProvider";
import { BagIcon, BoltIcon, CheckIcon, LockIcon, ShieldIcon } from "./icons";

export default function ProductBuyBox({
  product,
  stock,
}: {
  product: Product;
  stock: Record<string, number>;
}) {
  const { add } = useCart();
  const router = useRouter();
  const firstAvailable =
    product.variants.find((v) => (stock[v.id] ?? 0) > 0) ?? product.variants[0];
  const [selected, setSelected] = useState(firstAvailable?.id ?? "");
  const [added, setAdded] = useState(false);

  if (product.variants.length === 0)
    return (
      <div className="card rounded-[16px] border-[#2A2320] [background:#161211] p-5 text-sm font-medium text-[#B8ABA3] shadow-none">
        No plans are available right now — check back soon or ask on WhatsApp.
      </div>
    );

  const variant =
    product.variants.find((v) => v.id === selected) ?? product.variants[0];
  const available = (stock[variant.id] ?? 0) > 0;
  const save = variant.compareAtNgn
    ? Math.round((1 - variant.priceNgn / variant.compareAtNgn) * 100)
    : 0;

  return (
    <div className="card rounded-[16px] border-[#2A2320] [background:#161211] p-5 shadow-none sm:p-6">
      <p className="label font-display text-sm font-bold tracking-tight text-[#F7F2EE]">
        Choose your plan
      </p>
      <div
        className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3"
        role="radiogroup"
        aria-label="Plan"
      >
        {product.variants.map((v) => {
          const out = (stock[v.id] ?? 0) === 0;
          const active = variant.id === v.id;
          return (
            <button
              key={v.id}
              role="radio"
              aria-checked={active}
              disabled={out}
              onClick={() => {
                setSelected(v.id);
                setAdded(false);
              }}
              className={`rounded-[12px] border p-3.5 text-left transition-colors duration-150 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? "border-[#F97316] bg-[#1E1917]"
                  : "border-[#2A2320] bg-[#0B0908] hover:border-[#F97316]/60"
              }`}
            >
              <span className="block text-sm font-bold text-[#F7F2EE]">
                {v.label}
              </span>
              <span className="money mt-0.5 block text-sm font-bold text-[#F7F2EE]">
                {formatNgn(v.priceNgn)}
              </span>
              <span
                className={`mt-1 block text-[11px] font-semibold ${out ? "text-[#F87171]" : "text-[#34D399]"}`}
              >
                {out ? "Sold out" : `${stock[v.id]} in stock`}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-x-3 gap-y-1">
        <p
          key={variant.id}
          className="money text-4xl font-extrabold tracking-tight text-[#F7F2EE]"
        >
          {formatNgn(variant.priceNgn)}
        </p>
        {variant.compareAtNgn && (
          <p className="money pb-1.5 text-sm font-medium text-[#B8ABA3] line-through">
            {formatNgn(variant.compareAtNgn)}
          </p>
        )}
        {save > 0 && (
          <span className="badge mb-1.5 rounded-full border border-[#F5B544]/40 bg-[#1E1917] px-2.5 py-1 text-xs font-bold text-[#F5B544]">
            Save {save}%
          </span>
        )}
      </div>
      <p
        className={`mt-2 inline-flex items-center gap-1.5 text-sm font-semibold ${available ? "text-[#34D399]" : "text-[#F87171]"}`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${available ? "bg-[#34D399]" : "bg-[#F87171]"}`}
        />
        {available
          ? "In stock — delivered to your email instantly"
          : "Sold out — check back soon or ask on WhatsApp"}
      </p>

      <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
        <button
          disabled={!available}
          className="btn-primary rounded-[12px] py-3.5 text-[15px] shadow-none [background:#F97316] hover:[background:#EA580C] active:scale-[.98] disabled:[background:#1E1917]"
          onClick={() => {
            add(variant.id);
            router.push("/checkout");
          }}
        >
          <BoltIcon className="h-4 w-4" /> Buy now
        </button>
        <button
          disabled={!available}
          className="btn-secondary btn-ghost rounded-[12px] border-[#2A2320] bg-[#1E1917] py-3.5 text-[15px] font-bold text-[#F7F2EE] shadow-none hover:border-[#F97316]/60 active:scale-[.98] disabled:opacity-50"
          onClick={() => {
            add(variant.id);
            setAdded(true);
          }}
        >
          {added ? (
            <>
              <CheckIcon className="h-4 w-4 text-[#34D399]" /> Added to bag
            </>
          ) : (
            <>
              <BagIcon className="h-4 w-4" /> Add to bag
            </>
          )}
        </button>
      </div>

      <ul className="mt-5 space-y-2.5 border-t border-[#2A2320] pt-4 text-sm text-[#B8ABA3]">
        <li className="flex gap-2">
          <BoltIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]" />{" "}
          {product.deliveryNote}
        </li>
        <li className="flex gap-2">
          <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]" />{" "}
          {product.warrantyDays}-day replacement warranty
        </li>
        <li className="flex gap-2">
          <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#F97316]" /> Secure
          payment via Paystack (card / transfer)
        </li>
      </ul>
    </div>
  );
}
