import Link from "next/link";
import type { Product } from "@/lib/types";
import { formatNgn, minPrice } from "@/lib/data";
import ProductTile, { tintFor } from "./ProductTile";
import { ArrowRightIcon } from "./icons";

export default function ProductCard({ product, inStock }: { product: Product; inStock: boolean }) {
  return (
    <Link href={`/product/${product.slug}`}
      className="card group flex flex-col overflow-hidden transition hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-[0_8px_24px_rgba(16,24,20,.08)]">
      <div className={`relative grid h-32 place-items-center sm:h-36 ${tintFor(product.name).split(" ")[0]}`}>
        <ProductTile name={product.name} size="lg" className="bg-white/70 shadow-sm transition group-hover:scale-[1.04]" />
        {product.badge && (
          <span className="absolute left-3 top-3 rounded-full bg-zinc-950 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-white">
            {product.badge}
          </span>
        )}
        <span className={`absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
          inStock ? "bg-white text-emerald-700" : "bg-white text-zinc-500"}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${inStock ? "bg-emerald-500" : "bg-zinc-300"}`} />
          {inStock ? "In stock" : "Sold out"}
        </span>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="text-[11px] font-bold uppercase tracking-[.12em] text-zinc-400">{product.category}</p>
        <h3 className="mt-1 font-semibold leading-snug text-zinc-950">{product.name}</h3>
        <p className="mt-1 line-clamp-2 text-sm leading-relaxed text-zinc-500">{product.tagline}</p>
        <div className="mt-auto flex items-end justify-between pt-4">
          <p className="leading-none">
            <span className="block text-[11px] font-medium uppercase tracking-wide text-zinc-400">From</span>
            <span className="mt-1 block text-lg font-bold tracking-tight text-zinc-950">{formatNgn(minPrice(product))}</span>
          </p>
          <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700">
            View <ArrowRightIcon className="h-4 w-4 transition group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}
