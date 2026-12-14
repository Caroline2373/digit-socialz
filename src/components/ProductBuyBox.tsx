"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/lib/types";
import { formatNgn } from "@/lib/data";
import { useCart } from "./CartProvider";

export default function ProductBuyBox({ product, stock }: { product: Product; stock: Record<string, number> }) {
  if (product.variants.length === 0)
    return <div className="card p-5 font-semibold text-red-300">❌ No plans available right now — check back soon or ask on WhatsApp.</div>;
  const firstAvailable = product.variants.find((v) => (stock[v.id] ?? 0) > 0) ?? product.variants[0];
  const [selected, setSelected] = useState(firstAvailable.id);
  const [added, setAdded] = useState(false);
  const { add } = useCart();
  const router = useRouter();
  const variant = product.variants.find((v) => v.id === selected)!;
  const available = (stock[selected] ?? 0) > 0;
  const save = variant.compareAtNgn ? Math.round((1 - variant.priceNgn / variant.compareAtNgn) * 100) : 0;

  return (
    <div className="card p-5">
      <p className="text-sm font-bold uppercase tracking-widest text-white/50">Choose your plan</p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {product.variants.map((v) => {
          const out = (stock[v.id] ?? 0) === 0;
          return (
            <button key={v.id} disabled={out} onClick={() => setSelected(v.id)}
              className={`rounded-xl border p-3 text-left transition disabled:opacity-40 ${selected === v.id ? "border-violet-400 bg-violet-500/15" : "border-white/15 bg-white/5 hover:bg-white/10"}`}>
              <span className="block text-sm font-bold">{v.label}</span>
              <span className="block text-sm text-emerald-300">{formatNgn(v.priceNgn)}</span>
              <span className="block text-[11px] text-white/45">{out ? "Sold out" : `${stock[v.id]} in stock`}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-5 flex items-end gap-3">
        <p className="text-3xl font-extrabold">{formatNgn(variant.priceNgn)}</p>
        {variant.compareAtNgn && <p className="pb-1 text-white/40 line-through">{formatNgn(variant.compareAtNgn)}</p>}
        {save > 0 && <span className="mb-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-300">Save {save}%</span>}
      </div>
      <p className={`mt-1 text-sm font-semibold ${available ? "text-emerald-300" : "text-red-300"}`}>
        {available ? `✅ In stock — ${stock[selected]} available, delivered to your email instantly` : "❌ Sold out — check back soon or ask on WhatsApp"}
      </p>
      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <button disabled={!available} className="btn-primary" onClick={() => { add(selected); router.push("/checkout"); }}>
          ⚡ Buy Now
        </button>
        <button disabled={!available} className="btn-ghost" onClick={() => { add(selected); setAdded(true); }}>
          {added ? "✅ Added to cart" : "Add to Cart"}
        </button>
      </div>
      <ul className="mt-5 space-y-1.5 text-sm text-white/65">
        <li>⚡ {product.deliveryNote}</li>
        <li>🛡️ {product.warrantyDays}-day replacement warranty</li>
        <li>🔒 Secure payment via Paystack (card / transfer)</li>
      </ul>
    </div>
  );
}
