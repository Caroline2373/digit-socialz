"use client";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Product } from "@/lib/types";
import { minPrice } from "@/lib/data";
import ProductCard from "./ProductCard";
import BottomSheet from "./BottomSheet";
import {
  BoltIcon,
  EyeIcon,
  GridIcon,
  PackageIcon,
  SearchIcon,
  SlidersIcon,
  SparklesIcon,
  XIcon,
} from "./icons";

const CATEGORY_ICONS: Record<string, typeof SparklesIcon> = {
  "AI Tools": SparklesIcon,
  Editing: BoltIcon,
  Design: GridIcon,
  Streaming: EyeIcon,
};

export default function ShopClient({
  products,
  stockBySlug,
}: {
  products: Product[];
  stockBySlug: Record<string, number>;
}) {
  const categories = useMemo(
    () => ["All", ...new Set(products.map((p) => p.category))],
    [products],
  );
  const params = useSearchParams();
  const paramCat = params.get("category") ?? params.get("cat");
  const paramQ = params.get("q") ?? "";
  const [cat, setCat] = useState(
    paramCat && categories.includes(paramCat) ? paramCat : "All",
  );
  const [q, setQ] = useState(paramQ);
  /* Filtering runs on a debounced copy so each keystroke does not
 re-render the whole product grid; the input itself stays
 immediate. Header/hero search are submit-only, so they need
 no debounce. */
  const [debouncedQ, setDebouncedQ] = useState(paramQ);
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 150);
    return () => clearTimeout(t);
  }, [q]);
  /* A header search while already on /shop only changes the URL —
 sync state from it, or the new query would silently do nothing.
 (Typing does not change the URL, so this never fights the user.) */
  useEffect(() => {
    setQ(paramQ);
    setDebouncedQ(paramQ);
  }, [paramQ]);
  useEffect(() => {
    if (paramCat && categories.includes(paramCat)) setCat(paramCat);
  }, [paramCat, categories]);
  const [sort, setSort] = useState("featured");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Render in pages: a large catalog should not build hundreds of
  // cards (and logo images) at once. Filtering still runs over the
  // whole (small, admin-managed) catalog in memory.
  const PAGE_SIZE = 24;
  const [shown, setShown] = useState(PAGE_SIZE);
  const [sheetOpen, setSheetOpen] = useState(false);

  const results = useMemo(() => {
    const list = products.filter(
      (p) =>
        (cat === "All" || p.category === cat) &&
        (!inStockOnly || (stockBySlug[p.slug] ?? 0) > 0) &&
        (p.name + " " + p.tagline + " " + p.category)
          .toLowerCase()
          .includes(debouncedQ.trim().toLowerCase()),
    );
    if (sort === "price-asc")
      return [...list].sort((a, b) => minPrice(a) - minPrice(b));
    if (sort === "price-desc")
      return [...list].sort((a, b) => minPrice(b) - minPrice(a));
    if (sort === "name")
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    return [...list].sort(
      (a, b) =>
        Number((stockBySlug[b.slug] ?? 0) > 0) -
          Number((stockBySlug[a.slug] ?? 0) > 0) ||
        Number(b.featured) - Number(a.featured),
    );
  }, [products, cat, debouncedQ, sort, inStockOnly, stockBySlug]);

  const filterControls = (
    <>
      <select
        className="input h-11 w-full rounded-[14px] border-line bg-base py-0 text-cream shadow-none focus:border-accent focus:shadow-none sm:w-auto sm:max-w-[220px] sm:flex-1"
        value={sort}
        onChange={(e) => setSort(e.target.value)}
        aria-label="Sort products"
      >
        <option value="featured">Sort: Featured</option>
        <option value="price-asc">Price: low to high</option>
        <option value="price-desc">Price: high to low</option>
        <option value="name">Name A–Z</option>
      </select>
      <button
        type="button"
        aria-pressed={inStockOnly}
        onClick={() => setInStockOnly((v) => !v)}
        className={`chip gap-1.5 rounded-full py-2.5 shadow-none active:scale-[.98] ${inStockOnly ? "chip-active border-transparent text-on-accent bg-accent" : "border-line bg-raised text-muted hover:border-accent/60 hover:text-cream"}`}
      >
        In stock only
      </button>
      {(q || cat !== "All" || inStockOnly || sort !== "featured") && (
        <button
          type="button"
          onClick={() => {
            setQ("");
            setCat("All");
            setInStockOnly(false);
            setSort("featured");
          }}
          className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-accent hover:text-flame-300"
        >
          Clear all
        </button>
      )}
    </>
  );

  useEffect(() => {
    setShown(PAGE_SIZE);
  }, [debouncedQ, cat, sort, inStockOnly]);

  const inStockCount = products.filter(
    (p) => (stockBySlug[p.slug] ?? 0) > 0,
  ).length;

  return (
    <div className="pt-5 sm:pt-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow text-[11px] font-bold uppercase tracking-[.2em] text-accent">
            Digit Socialz shop
          </p>
          <h1 className="section-title mt-1 font-display text-[28px] font-bold tracking-tight text-cream sm:text-4xl">
            Browse products
          </h1>
          <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-muted">
            <BoltIcon className="h-3.5 w-3.5 text-success" />
            {inStockCount} of {products.length} products in stock · delivered
            automatically after payment
          </p>
        </div>
      </div>

      {/* Pill search + filter */}
      <div className="mt-5 flex gap-2.5">
        <label className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute left-4 top-[13px] h-[18px] w-[18px] text-muted" />
          <input
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            className="input h-12 w-full rounded-[14px] border-line bg-surface pl-11 pr-12 text-base text-cream shadow-none placeholder:text-muted focus:border-accent focus:shadow-none"
            placeholder="Search CapCut, ChatGPT, Netflix…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search products"
          />
          {q && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQ("")}
              className="absolute inset-y-0 right-1 my-auto grid h-11 w-11 place-items-center rounded-[14px] text-muted hover:bg-raised hover:text-cream active:scale-[.98]"
            >
              <XIcon className="h-4 w-4" />
            </button>
          )}
        </label>
        <button
          type="button"
          onClick={() => {
            // Phones get a bottom sheet; larger screens keep the
            // inline filter panel.
            if (window.matchMedia("(max-width: 767px)").matches)
              setSheetOpen(true);
            else setFiltersOpen((v) => !v);
          }}
          aria-expanded={filtersOpen || sheetOpen}
          aria-haspopup="dialog"
          aria-controls="shop-filters"
          className={`inline-flex h-12 shrink-0 items-center gap-2 rounded-[14px] border px-4 text-sm font-bold active:scale-[.98] ${
            filtersOpen || sheetOpen || inStockOnly || sort !== "featured"
              ? "border-accent/60 bg-raised text-flame-300"
              : "border-line bg-surface text-cream hover:border-accent/60"
          }`}
        >
          <SlidersIcon className="h-[18px] w-[18px]" />
          <span className="hidden sm:inline">Filters</span>
        </button>
      </div>

      {filtersOpen && (
        <div
          id="shop-filters"
          className="card mt-3 flex flex-wrap items-center gap-2.5 rounded-[20px] border-line bg-surface p-3.5 shadow-none"
        >
          {filterControls}
        </div>
      )}

      {/* Category chips */}
      <div
        className="no-scrollbar -mx-4 mt-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0"
        role="group"
        aria-label="Filter by category"
      >
        {categories.map((c) => {
          const Icon =
            c === "All" ? GridIcon : (CATEGORY_ICONS[c] ?? PackageIcon);
          const active = cat === c;
          return (
            <button
              key={c}
              onClick={() => setCat(c)}
              aria-pressed={active}
              className={`chip shrink-0 snap-start gap-2 rounded-full shadow-none active:scale-[.98] ${
                active
                  ? "chip-active border-transparent text-on-accent bg-accent"
                  : "border-line bg-surface text-muted hover:border-accent/60 hover:text-cream"
              }`}
            >
              <Icon
                className={`h-4 w-4 ${active ? "text-on-accent" : "text-accent"}`}
              />
              {c === "All" ? "All products" : c}
            </button>
          );
        })}
      </div>

      <p
        className="mt-4 text-[13px] font-medium text-muted"
        aria-live="polite"
      >
        {results.length} product{results.length === 1 ? "" : "s"}
        {cat !== "All" ? ` in ${cat}` : ""}
        {debouncedQ.trim() ? ` matching “${debouncedQ.trim()}”` : ""}
      </p>

      {results.length === 0 ? (
        <div className="card mt-4 rounded-[20px] border-line bg-surface px-6 py-14 text-center shadow-none">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-[14px] border border-line bg-raised text-accent">
            <SearchIcon className="h-5 w-5" />
          </span>
          <p className="mt-4 font-display font-bold text-cream">
            No products match your search
          </p>
          <p className="mt-1 text-sm text-muted">
            Try a different name or category.
          </p>
          <button
            className="btn-secondary btn-ghost mt-5 rounded-[14px] border-line bg-raised px-6 py-3 font-bold text-cream shadow-none hover:border-accent/60 active:scale-[.98]"
            onClick={() => {
              setQ("");
              setCat("All");
              setInStockOnly(false);
            }}
          >
            Clear filters
          </button>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
          {results.slice(0, shown).map((p, i) => (
            <ProductCard
              key={p.slug}
              product={p}
              stockCount={stockBySlug[p.slug] ?? 0}
              className={i < 8 ? "stagger-item" : ""}
              style={
                i < 8
                  ? ({ "--stagger-delay": `${i * 30}ms` } as React.CSSProperties)
                  : undefined
              }
            />
          ))}
        </div>
      )}
      {results.length > shown && (
        <div className="mt-6 text-center">
          <button
            type="button"
            className="btn-ghost px-6 py-3"
            onClick={() => setShown((n) => n + PAGE_SIZE)}
          >
            Show more products ({results.length - shown} more)
          </button>
        </div>
      )}

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Filter products"
      >
        <div className="flex flex-col items-stretch gap-3">
          {filterControls}
          <button
            type="button"
            className="btn-primary mt-1 w-full"
            onClick={() => setSheetOpen(false)}
          >
            Show {results.length} product{results.length === 1 ? "" : "s"}
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}
