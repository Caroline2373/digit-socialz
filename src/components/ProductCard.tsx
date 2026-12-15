import { memo } from "react";
import Link from "next/link";
import type { Product } from "@/lib/types";
import { formatNgn, minPrice } from "@/lib/data";
import { accentFor, initials, solidFor } from "./ProductTile";
import { BoltIcon, LockIcon } from "./icons";

/**
 * Shelf card (premium fintech): consistent 16/10 tile panel with
 * initials, category, two-line name, bold tabular price and one
 * clear action. Badges: "Instant delivery" when in stock,
 * "Popular" only for featured products. Locked (signed-out home
 * preview) never renders a price — sign-in wall logic unchanged.
 */
function ProductCard({
  product,
  stockCount = 0,
  locked = false,
}: {
  product: Product;
  stockCount?: number;
  /** Locked preview on the public home page (sign-in required). */
  locked?: boolean;
}) {
  const inStock = stockCount > 0;
  const href = locked ? "/login?next=/shop" : `/product/${product.slug}`;
  return (
    <article className="card group flex flex-col overflow-hidden rounded-[16px] border-[#2A2320] [background:#161211] p-3 shadow-none transition-colors duration-150 hover:border-[#F97316]/50 sm:p-3.5">
      <Link
        href={href}
        aria-label={`${product.name} — ${locked ? "sign in to view" : "view product"}`}
        className={`relative grid aspect-[16/10] w-full place-items-center overflow-hidden rounded-[12px] border border-[#2A2320] ${solidFor(product.name)}`}
      >
        <span
          aria-hidden="true"
          className={`font-display text-4xl font-bold tracking-tight sm:text-5xl ${accentFor(product.name)}`}
        >
          {initials(product.name)}
        </span>
        <span className="absolute left-2 top-2 flex flex-wrap gap-1.5">
          {product.featured && (
            <span className="badge inline-flex items-center rounded-full border border-[#F5B544]/40 bg-[#0B0908]/80 px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide text-[#F5B544]">
              Popular
            </span>
          )}
          {product.badge && !product.featured && (
            <span className="badge inline-flex items-center rounded-full border border-[#2A2320] bg-[#0B0908]/80 px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide text-[#F7F2EE]">
              {product.badge}
            </span>
          )}
        </span>
        {inStock && !locked ? (
          <span className="badge absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full border border-[#34D399]/40 bg-[#0B0908]/80 px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide text-[#34D399]">
            <BoltIcon className="h-3 w-3" /> Instant delivery
          </span>
        ) : !inStock && !locked ? (
          <span className="badge absolute bottom-2 left-2 inline-flex items-center rounded-full border border-[#2A2320] bg-[#0B0908]/80 px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide text-[#B8ABA3]">
            Sold out
          </span>
        ) : null}
      </Link>

      <p className="mt-3 truncate text-[11px] font-bold uppercase tracking-[.14em] text-[#B8ABA3]">
        {product.category}
      </p>
      <Link href={href} className="mt-1 block min-w-0">
        <h3 className="line-clamp-2 min-h-[2.6em] font-display text-[15px] font-bold leading-snug tracking-tight text-[#F7F2EE] group-hover:text-[#FDBA74]">
          {product.name}
        </h3>
        <p className="mt-0.5 line-clamp-1 text-xs text-[#B8ABA3]">
          {product.tagline}
        </p>
      </Link>

      <div className="mt-auto pt-3">
        {locked ? (
          <p className="flex items-center gap-1.5 text-sm font-bold text-[#F7F2EE]">
            <LockIcon className="h-4 w-4 text-[#F97316]" /> Members&apos; price
          </p>
        ) : (
          <p className="money text-lg font-extrabold leading-none text-[#F7F2EE]">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-[#B8ABA3]">
              From
            </span>
            {formatNgn(minPrice(product))}
          </p>
        )}
        <p className="mt-1.5 text-[11px] font-medium text-[#B8ABA3]">
          {locked
            ? "Sign in to see price and stock"
            : inStock
              ? `${stockCount} in stock · delivered instantly`
              : "Restocking soon"}
        </p>
        <Link
          href={href}
          className={
            locked || inStock
              ? "btn-primary mt-3 w-full rounded-[12px] px-4 py-2.5 text-sm shadow-none [background:#F97316] hover:[background:#EA580C] active:scale-[.98]"
              : "btn-secondary btn-ghost mt-3 w-full rounded-[12px] border-[#2A2320] bg-[#1E1917] px-4 py-2.5 text-sm font-bold text-[#B8ABA3] shadow-none hover:border-[#F97316]/50 hover:text-[#F7F2EE] active:scale-[.98]"
          }
        >
          {locked ? "Sign in to view" : inStock ? "View product" : "Sold out — view"}
        </Link>
      </div>
    </article>
  );
}

/* Memoized: shop filtering re-renders the grid on every debounced
 keystroke; cards whose product/stock props are unchanged skip. */
export default memo(ProductCard);
