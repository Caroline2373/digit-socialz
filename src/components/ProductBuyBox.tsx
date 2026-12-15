"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/lib/types";
import { formatNgn } from "@/lib/data";
import { useCart } from "./CartProvider";
import { BoltIcon, CheckIcon, LockIcon, ShieldIcon } from "./icons";

export default function ProductBuyBox({ product, stock }: { product: Product; stock: Record<string, number> }) {
  const { add } = useCart();
  const router = useRouter();
  const firstAvailable = product.variants.find((v) => (stock[v.id] ?? 0) > 0) ?? product.variants[0];
  const [selected, setSelected] = useState(firstAvailable?.id ?? "");
  const [added, setAdded] = useState(false);

  if (product.variants.length === 0)
    return (
      <div className="card p-5 text-sm font-medium text-zinc-700">
        No plans are available right now — check back soon or ask on WhatsApp.
      </div>
    );

  const variant = product.variants.find((v) => v.id === selected) ?? product.variants[0];
  const available = (stock[variant.id] ?? 0) > 0;
  const save = variant.compareAtNgn ? Math.round((1 - variant.priceNgn / variant.compareAtNgn) * 100) : 0;

  return (
    <div className="card p-5 sm:p-6">
      <p className="text-sm font-semibold text-zinc-950">Choose your plan</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Plan">
        {product.variants.map((v) => {
          const out = (stock[v.id] ?? 0) === 0;
          const active = variant.id === v.id;
          return (
            <button key={v.id} role="radio" aria-checked={active} disabled={out}
              onClick={() => { setSelected(v.id); setAdded(false); }}
              className={`rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                active ? "border-emerald-700 bg-emerald-50 ring-1 ring-emerald-700" : "border-zinc-200 bg-white hover:border-zinc-300"}`}>
              <span className="block text-sm font-semibold text-zinc-950">{v.label}</span>
              <span className="mt-0.5 block text-sm font-medium text-zinc-700">{formatNgn(v.priceNgn)}</span>
              <span className="mt-0.5 block text-[11px] text-zinc-500">{out ? "Sold out" : `${stock[v.id]} in stock`}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-5 flex flex-wrap items-end gap-x-3 gap-y-1">
        <p className="text-3xl font-bold tracking-tight text-zinc-950">{formatNgn(variant.priceNgn)}</p>
        {variant.compareAtNgn && <p className="pb-1 text-sm text-zinc-400 line-through">{formatNgn(variant.compareAtNgn)}</p>}
        {save > 0 && <span className="mb-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">Save {save}%</span>}
      </div>
      <p className={`mt-1.5 inline-flex items-center gap-1.5 text-sm font-medium ${available ? "text-emerald-700" : "text-red-600"}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${available ? "bg-emerald-500" : "bg-red-400"}`} />
        {available ? `In stock — delivered to your email instantly` : "Sold out — check back soon or ask on WhatsApp"}
      </p>

      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <button disabled={!available} className="btn-accent py-3"
          onClick={() => { add(variant.id); router.push("/checkout"); }}>
          Buy now
        </button>
        <button disabled={!available} className="btn-ghost py-3"
          onClick={() => { add(variant.id); setAdded(true); }}>
          {added ? <><CheckIcon className="h-4 w-4" /> Added to cart</> : "Add to cart"}
        </button>
      </div>

      <ul className="mt-5 space-y-2 border-t border-zinc-100 pt-4 text-sm text-zinc-600">
        <li className="flex gap-2"><BoltIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" /> {product.deliveryNote}</li>
        <li className="flex gap-2"><ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" /> {product.warrantyDays}-day replacement warranty</li>
        <li className="flex gap-2"><LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" /> Secure payment via Paystack (card / transfer)</li>
      </ul>
    </div>
  );
}
