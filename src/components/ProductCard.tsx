import Link from "next/link";
import type { Product } from "@/lib/types";
import { formatNgn, minPrice } from "@/lib/data";

export default function ProductCard({ product, inStock }: { product: Product; inStock: boolean }) {
  return (
    <Link href={`/product/${product.slug}`} className="card group overflow-hidden transition hover:border-violet-400/50 hover:bg-white/[.06]">
      <div className={`relative grid h-32 place-items-center bg-gradient-to-br ${product.gradient}`}>
        <span className="text-6xl drop-shadow-lg transition group-hover:scale-110">{product.emoji}</span>
        {product.badge && <span className="absolute left-3 top-3 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide">{product.badge}</span>}
        <span className={`absolute right-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-bold ${inStock ? "bg-emerald-500/90" : "bg-red-500/90"}`}>
          {inStock ? "In Stock" : "Sold Out"}
        </span>
      </div>
      <div className="p-4">
        <p className="text-[11px] font-bold uppercase tracking-widest text-violet-300">{product.category}</p>
        <h3 className="mt-1 font-bold leading-tight">{product.name}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-white/55">{product.tagline}</p>
        <p className="mt-2 text-xs text-white/50">⭐ {product.rating} · {product.sales.toLocaleString()} sold · ⚡ Instant email delivery</p>
        <div className="mt-3 flex items-end justify-between">
          <p><span className="text-xs text-white/50">from </span><span className="text-lg font-extrabold text-emerald-300">{formatNgn(minPrice(product))}</span></p>
          <span className="rounded-lg bg-violet-600 px-3 py-1.5 text-sm font-semibold">Buy →</span>
        </div>
      </div>
    </Link>
  );
}
