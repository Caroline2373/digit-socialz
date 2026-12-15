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
 * count — sign-in wall logic unchanged. `tone="cream"` pins the
 * card to white / near-black for the always-cream landing
 * sections, in both themes; the default follows theme tokens.
 * No ratings, sales counts or badge claims are displayed.
 */
function ProductCard({
  product,
  stockCount = 0,
  locked = false,
  tone = "theme",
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
  const cream = tone === "cream";
  const href = locked
    ? `/login?next=${encodeURIComponent(`/product/${product.slug}`)}&reason=signin`
    : `/product/${product.slug}`;

  const muted = cream ? "text-[#65564c]" : "text-muted";
  const actionCls = locked
    ? cream
      ? "bg-[#1c1410] text-[#fff8f0] hover:bg-[#2a1e17]"
      : "bg-inverse text-on-inverse hover:opacity-90"
    : inStock
      ? "bg-accent text-white hover:bg-accent-strong"
      : cream
        ? "border border-[#e7ddd3] bg-white text-[#65564c] hover:border-[#ea580c]/60 hover:text-[#1c1410]"
        : "border border-line bg-raised text-muted hover:border-accent/50 hover:text-cream";

  return (
    <article
      style={style}
      className={`group flex flex-col overflow-hidden rounded-[20px] border p-3 transition-colors duration-150 sm:p-3.5 ${
        cream
          ? "border-[#e7ddd3] bg-white text-[#1c1410] hover:border-[#ea580c]/50"
          : "border-line bg-surface text-cream hover:border-accent/50"
      } ${className}`}
    >
      <div
        className={`relative overflow-hidden rounded-[14px] border ${
          cream ? "border-[#e7ddd3] bg-[#f3ede6]" : "border-line bg-tile"
        }`}
      >
        <Link
          href={href}
          aria-label={`${product.name} — ${locked ? "sign in to view" : "view product"}`}
          className="grid aspect-[4/3] w-full place-items-center sm:aspect-[16/10]"
        >
          <ProductLogo name={product.name} logoUrl={product.logoUrl} size="md" />
        </Link>

        {!locked &&
          (inStock ? (
            <span
              className={`pointer-events-none absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full border px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide ${
                cream
                  ? "border-emerald-700/30 bg-white text-emerald-800"
                  : "border-success/40 bg-surface text-success"
              }`}
            >
              <BoltIcon className="h-3 w-3" /> Instant
            </span>
          ) : (
            <span
              className={`pointer-events-none absolute bottom-2 left-2 inline-flex items-center rounded-full border px-2 py-[3px] text-[10px] font-bold uppercase tracking-wide ${
                cream
                  ? "border-[#e7ddd3] bg-white text-[#65564c]"
                  : "border-line bg-surface text-muted"
              }`}
            >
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
            className={`absolute right-1.5 top-1.5 grid h-11 w-11 place-items-center rounded-full border transition-colors duration-150 active:scale-95 ${
              cream
                ? "border-[#e7ddd3] bg-white"
                : "border-line bg-surface"
            } ${
              saved
                ? "text-accent [&_path]:fill-current"
                : cream
                  ? "text-[#65564c] hover:text-[#ea580c]"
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
        <h3 className="line-clamp-2 min-h-[2.6em] font-display text-[15px] font-bold leading-snug tracking-tight group-hover:text-accent-strong">
          {product.name}
        </h3>
      </Link>

      <div className="mt-auto pt-2.5">
        {locked ? (
          <p className="flex items-center gap-1.5 text-sm font-bold">
            <LockIcon className="h-4 w-4 shrink-0 text-accent" />
            Members&apos; price
          </p>
        ) : price > 0 ? (
          <p className="money text-lg font-extrabold leading-none">
            <span
              className={`mr-1 text-[11px] font-semibold uppercase tracking-wide ${muted}`}
            >
              From
            </span>
            {formatNgn(price)}
          </p>
        ) : (
          <p className="text-sm font-bold">See plans</p>
        )}

        <p
          className={`mt-1.5 flex items-center gap-1.5 text-[11px] font-medium ${muted}`}
        >
          {locked ? (
            "Sign in to see price and stock"
          ) : inStock ? (
            <>
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  cream ? "bg-emerald-700" : "bg-success"
                }`}
              />
              {stockCount} in stock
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
          className={`mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-full px-4 text-sm font-bold transition-colors duration-150 active:scale-[.98] ${actionCls}`}
        >
          {locked ? "Sign in to view" : inStock ? "Buy" : "Sold out"}
        </Link>
      </div>
    </article>
  );
}

/* Memoized: shop filtering re-renders the grid on every debounced
 keystroke; cards whose product/stock props are unchanged skip. */
export default memo(ProductCard);
