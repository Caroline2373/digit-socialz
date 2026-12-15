import { memo } from "react";
import Link from "next/link";
import type { Product } from "@/lib/types";
import { formatNgn, minPrice } from "@/lib/data";
import ProductLogo from "./ProductLogo";
import { BoltIcon, LockIcon } from "./icons";

/**
 * Shelf card (premium fintech): consistent 16/10 raised panel with
 * the product logo (letter-badge fallback), category, two-line
 * name, bold tabular price and one
 * clear action. Badges: "Instant delivery" when in stock,
 * "Popular" only for featured products. Locked (signed-out home
 * preview) never renders a price — sign-in wall logic unchanged.
 */
function ProductCard({
  product,
  stockCount = 0,
  locked = false,
  className = "",
  style,
}: {
  product: Product;
  stockCount?: number;
  /** Locked preview on the public home page (sign-in required). */
  locked?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const inStock = stockCount > 0;
  const href = locked ? "/login?next=/shop" : `/product/${product.slug}`;
  return (
    <article style={style} className={`card group flex flex-col overflow-hidden ${className}  rounded-[20px] border-line bg-surface p-3 shadow-none transition-colors duration-150 hover:border-accent/50 sm:p-3.5`}>
      <Link
        href={href}
        aria-label={`${product.name} — ${locked ? "sign in to view" : "view product"}`}
        className="relative grid aspect-[16/10] w-full place-items-center overflow-hidden rounded-[14px] border border-line bg-raised"
      >
        <ProductLogo name={product.name} logoUrl={product.logoUrl} size="lg" />
        <span className="absolute left-2 top-2 flex flex-wrap gap-1.5">
          {product.featured && (
            <span className="badge inline-flex items-center rounded-full border border-accent/40 bg-base/80 px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide text-accent">
              Popular
            </span>
          )}
          {product.badge && !product.featured && (
            <span className="badge inline-flex items-center rounded-full border border-line bg-base/80 px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide text-cream">
              {product.badge}
            </span>
          )}
        </span>
        {inStock && !locked ? (
          <span className="badge absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full border border-success/40 bg-base/80 px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide text-success">
            <BoltIcon className="h-3 w-3" /> Instant delivery
          </span>
        ) : !inStock && !locked ? (
          <span className="badge absolute bottom-2 left-2 inline-flex items-center rounded-full border border-line bg-base/80 px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide text-muted">
            Sold out
          </span>
        ) : null}
      </Link>

      <p className="mt-3 truncate text-[11px] font-bold uppercase tracking-[.14em] text-muted">
        {product.category}
      </p>
      <Link href={href} className="mt-1 block min-w-0">
        <h3 className="line-clamp-2 min-h-[2.6em] font-display text-[15px] font-bold leading-snug tracking-tight text-cream group-hover:text-flame-300">
          {product.name}
        </h3>
        <p className="mt-0.5 line-clamp-1 text-xs text-muted">
          {product.tagline}
        </p>
      </Link>

      <div className="mt-auto pt-3">
        {locked ? (
          <p className="flex items-center gap-1.5 text-sm font-bold text-cream">
            <LockIcon className="h-4 w-4 text-accent" /> Members&apos; price
          </p>
        ) : (
          <p className="money text-lg font-extrabold leading-none text-cream">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
              From
            </span>
            {formatNgn(minPrice(product))}
          </p>
        )}
        <p className="mt-1.5 text-[11px] font-medium text-muted">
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
              ? "btn-primary mt-3 w-full rounded-[14px] px-4 py-2.5 text-sm shadow-none bg-accent hover:bg-accent-strong active:scale-[.98]"
              : "btn-secondary btn-ghost mt-3 w-full rounded-[14px] border-line bg-raised px-4 py-2.5 text-sm font-bold text-muted shadow-none hover:border-accent/50 hover:text-cream active:scale-[.98]"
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
