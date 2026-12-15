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
      <div className="card p-5 text-sm font-medium text-zinc-300">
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
    <div className="card p-5 sm:p-6">
      <p className="text-sm font-extrabold tracking-tight text-white">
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
              className={`rounded-2xl border p-3.5 text-left transition duration-300 disabled:cursor-not-allowed disabled:opacity-40 ${
                active
                  ? "border-flame-500/70 bg-flame-500/12"
                  : "border-white/[.08] bg-white/[.03] hover:border-flame-500/40"
              }`}
            >
              <span className="block text-sm font-bold text-white">
                {v.label}
              </span>
              <span className="mt-0.5 block text-sm font-semibold text-zinc-300">
                {formatNgn(v.priceNgn)}
              </span>
              <span
                className={`mt-1 block text-[11px] font-medium ${out ? "text-zinc-500" : "text-flame-300"}`}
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
          className="text-4xl font-extrabold tracking-tight text-white"
        >
          {formatNgn(variant.priceNgn)}
        </p>
        {variant.compareAtNgn && (
          <p className="pb-1.5 text-sm font-medium text-zinc-500 line-through">
            {formatNgn(variant.compareAtNgn)}
          </p>
        )}
        {save > 0 && (
          <span className="mb-1.5 rounded-lg bg-flame-500/15 px-2.5 py-1 text-xs font-extrabold text-flame-300 border border-flame-500/30">
            Save {save}%
          </span>
        )}
      </div>
      <p
        className={`mt-2 inline-flex items-center gap-1.5 text-sm font-semibold ${available ? "text-flame-300" : "text-red-400"}`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-lg ${available ? "bg-flame-400" : "bg-red-400"}`}
        />
        {available
          ? "In stock — delivered to your email instantly"
          : "Sold out — check back soon or ask on WhatsApp"}
      </p>

      <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
        <button
          disabled={!available}
          className="btn-primary py-3.5 text-[15px]"
          onClick={() => {
            add(variant.id);
            router.push("/checkout");
          }}
        >
          <BoltIcon className="h-4 w-4" /> Buy now
        </button>
        <button
          disabled={!available}
          className="btn-ghost py-3.5 text-[15px]"
          onClick={() => {
            add(variant.id);
            setAdded(true);
          }}
        >
          {added ? (
            <>
              <CheckIcon className="h-4 w-4 text-flame-400" /> Added to bag
            </>
          ) : (
            <>
              <BagIcon className="h-4 w-4" /> Add to bag
            </>
          )}
        </button>
      </div>

      <ul className="mt-5 space-y-2.5 border-t border-white/[.06] pt-4 text-sm text-zinc-400">
        <li className="flex gap-2">
          <BoltIcon className="mt-0.5 h-4 w-4 shrink-0 text-flame-400" />{" "}
          {product.deliveryNote}
        </li>
        <li className="flex gap-2">
          <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-flame-400" />{" "}
          {product.warrantyDays}-day replacement warranty
        </li>
        <li className="flex gap-2">
          <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-flame-400" /> Secure
          payment via Paystack (card / transfer)
        </li>
      </ul>
    </div>
  );
}
