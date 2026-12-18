import { memo } from "react";
import Link from "next/link";
import type { Product } from "@/lib/types";
import { formatNgn, minPrice } from "@/lib/data";
import ProductLogo from "./ProductLogo";
import { BoltIcon, HeartIcon, LockIcon } from "./icons";

/**
 * Shelf card: logo tile with an "Instant" badge when in stock,
 * category, two-line name, bold tabular price, stock line and one
 * Buy action. An optional heart (shop grid) saves to the wishlist;
 * the parent owns that state and its localStorage persistence.
 *
 * Locked (signed-out preview) never renders a price or a stock
 * count — sign-in wall logic unchanged. `tone` is kept for API
 * compatibility with existing callers but ignored: the card
 * always follows the active theme tokens.
 * No ratings, sales counts or badge claims are displayed.
 */
function ProductCard({
  product,
  stockCount = 0,
  locked = false,
  tone: _tone = "theme",
  saved = false,
  onToggleSave,
  className = "",
  style,
}: {
  product: Product;
  stockCount?: number;
  /** Locked preview on the public home page (sign-in required). */
  locked?: boolean;
  tone?: "theme" | "cream";
  /** Wishlist state; heart renders only when onToggleSave is set. */
  saved?: boolean;
  onToggleSave?: (product: Product) => void;
  className?: string;
  style?: React.CSSProperties;
}) {
  const inStock = stockCount > 0;
  const price = minPrice(product);
  const href = locked
    ? `/login?next=${encodeURIComponent(`/product/${product.slug}`)}&reason=signin`
    : `/product/${product.slug}`;

  const muted = "text-muted";
  const actionCls = locked
    ? "border border-line bg-raised text-cream hover:border-accent/60 hover:text-accent-strong"
    : inStock
      ? "bg-accent text-on-accent hover:bg-accent-strong"
      : "border border-line bg-raised text-muted hover:border-accent/50 hover:text-cream";

  return (
    <article
      style={style}
      className={`group flex min-w-0 max-w-full flex-col overflow-hidden rounded-[20px] border border-line bg-surface p-3 text-cream transition-colors duration-150 hover:border-accent/50 sm:p-3.5 ${className}`}
    >
      <div className="relative min-w-0 max-w-full overflow-hidden rounded-[14px] border border-line bg-tile">
        <Link
          href={href}
          tabIndex={-1}
          aria-hidden="true"
          aria-label={`${product.name} — ${locked ? "sign in to view" : "view product"}`}
          className="grid aspect-[4/3] w-full min-w-0 max-w-full place-items-center sm:aspect-[16/10]"
        >
          <ProductLogo name={product.name} logoUrl={product.logoUrl} size="md" />
        </Link>

        {!locked &&
          (inStock ? (
            <span className="pointer-events-none absolute bottom-2 left-2 inline-flex max-w-[calc(100%-1rem)] items-center gap-1 truncate rounded-full border border-success/40 bg-surface px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide text-success">
              <BoltIcon className="h-3 w-3" /> Instant
            </span>
          ) : (
            <span className="pointer-events-none absolute bottom-2 left-2 inline-flex max-w-[calc(100%-1rem)] items-center truncate rounded-full border border-line bg-surface px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide text-muted">
              Sold out
            </span>
          ))}

        {onToggleSave && !locked && (
          <button
            type="button"
            onClick={() => onToggleSave(product)}
            aria-pressed={saved}
            aria-label={
              saved
                ? `Remove ${product.name} from your wishlist`
                : `Save ${product.name} to your wishlist`
            }
            className={`absolute right-1.5 top-1.5 grid h-11 min-h-11 w-11 min-w-11 shrink-0 place-items-center rounded-full border border-line bg-surface transition-colors duration-150 active:scale-95 ${
              saved
                ? "text-accent [&_path]:fill-current"
                : "text-muted hover:text-accent"
            }`}
          >
            <HeartIcon className="h-[18px] w-[18px]" />
          </button>
        )}
      </div>

      <p
        className={`mt-3 truncate text-[11px] font-bold uppercase tracking-[.14em] ${muted}`}
      >
        {product.category}
      </p>
      <Link href={href} className="mt-1 block min-w-0">
        <h3 className="line-clamp-2 min-h-[2.6em] min-w-0 break-words font-display text-[15px] font-bold leading-snug tracking-tight group-hover:text-accent-strong">
          {product.name}
        </h3>
      </Link>

      {!locked && product.variants[0] && (
        <p className="mt-1 truncate text-xs font-medium text-muted">{product.variants[0].label} · {product.warrantyDays}-day warranty</p>
      )}
      <div className="mt-auto min-w-0 pt-2.5">
        {locked ? (
          <p className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm font-bold">
            <LockIcon className="h-4 w-4 shrink-0 text-accent" />
            Members&apos; price
          </p>
        ) : price > 0 ? (
          <p className="money flex min-w-0 max-w-full flex-wrap items-baseline gap-x-1 text-lg font-extrabold leading-none">
            <span
              className={`shrink-0 text-[11px] font-semibold uppercase tracking-wide ${muted}`}
            >
              From
            </span>
            <span className="min-w-0 max-w-full truncate">{formatNgn(price)}</span>
          </p>
        ) : (
          <p className="text-sm font-bold">See plans</p>
        )}

        <p
          className={`mt-1.5 flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] font-medium ${muted}`}
        >
          {locked ? (
            "Sign in to see price and stock"
          ) : inStock ? (
            <>
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-success"
              />
              <span className="min-w-0 break-words">{stockCount} in stock</span>
            </>
          ) : (
            "Out of stock — restocking"
          )}
        </p>

        <Link
          href={href}
          aria-label={
            locked
              ? `Sign in to view ${product.name}`
              : inStock
                ? `Buy ${product.name}`
                : `View ${product.name} (sold out)`
          }
          className={`mt-3 inline-flex min-h-11 w-full min-w-0 max-w-full items-center justify-center rounded-full px-3 text-center text-sm font-bold transition-colors duration-150 active:scale-[.98] ${actionCls}`}
        >
          {locked ? "Sign in to view" : inStock ? "Choose plan" : "Sold out"}
        </Link>
      </div>
    </article>
  );
}

/* Memoized: shop filtering re-renders the grid on every debounced
 keystroke; cards whose product/stock props are unchanged skip. */
export default memo(ProductCard);
