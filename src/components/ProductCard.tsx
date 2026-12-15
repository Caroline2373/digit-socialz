import Link from "next/link";
import type { Product } from "@/lib/types";
import { formatNgn, minPrice } from "@/lib/data";
import ProductTile from "./ProductTile";
import { BoltIcon } from "./icons";

/**
 * Slim marketplace card: small brand tile, Instant pill, two-line title,
 * bold price, stock count and a white Buy pill — compact 2-col on mobile.
 */
export default function ProductCard({
  product, stockCount = 0, locked = false,
}: {
  product: Product;
  stockCount?: number;
  /** Locked preview on the public home page (sign-in required). */
  locked?: boolean;
}) {
  const inStock = stockCount > 0;
  const href = locked ? "/login?next=/shop" : `/product/${product.slug}`;
  return (
    <article className="group relative flex flex-col rounded-[1.35rem] border border-white/[.07] bg-panel p-3.5 shadow-card transition duration-300 hover:-translate-y-1 hover:border-flame-500/40 hover:shadow-lift sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <ProductTile name={product.name} size="sm" className="transition duration-300 group-hover:scale-105" />
        {inStock ? (
          <span className="instant-pill"><BoltIcon className="h-3 w-3" /> Instant</span>
        ) : (
          <span className="rounded-full bg-white/[.05] px-2 py-[3px] text-[10px] font-extrabold uppercase tracking-wide text-zinc-500 ring-1 ring-inset ring-white/10">
            Sold out
          </span>
        )}
      </div>

      <Link href={href} className="mt-3 block min-w-0" aria-label={`${product.name} — ${locked ? "sign in to view" : "view product"}`}>
        <h3 className="line-clamp-2 min-h-[2.6em] text-[15px] font-bold leading-snug tracking-tight text-white transition group-hover:text-flame-200">
          {product.name}
          <span className="font-semibold text-zinc-400"> — {product.tagline}</span>
        </h3>
        <p className="mt-1 truncate text-xs font-medium text-zinc-500">
          {product.category}{product.badge ? ` · ${product.badge}` : ""}
        </p>
      </Link>

      <div className="mt-auto flex items-end justify-between gap-2 pt-3.5">
        <div className="min-w-0 leading-none">
          <p className={`text-[17px] font-extrabold tracking-tight text-white ${locked ? "select-none blur-[3px]" : ""}`} aria-hidden={locked}>
            {locked ? "₦ •,•••" : formatNgn(minPrice(product))}
          </p>
          <p className="mt-1.5 text-[11px] font-medium text-zinc-500">
            {locked ? "Sign in to view" : inStock ? `${stockCount} in stock` : "Restocking soon"}
          </p>
        </div>
        <Link href={href}
          className={`shrink-0 rounded-full px-4 py-2 text-[13px] font-extrabold transition duration-300 active:scale-95 ${
            inStock || locked
              ? "bg-white text-zinc-950 hover:bg-flame-500 hover:text-white"
              : "pointer-events-none bg-white/[.06] text-zinc-500"
          }`}>
          {locked ? "Unlock" : "Buy"}
        </Link>
      </div>
    </article>
  );
}
