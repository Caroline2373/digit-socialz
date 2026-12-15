"use client";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Product } from "@/lib/types";
import { minPrice } from "@/lib/data";
import ProductCard from "./ProductCard";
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

  const inStockCount = products.filter(
    (p) => (stockBySlug[p.slug] ?? 0) > 0,
  ).length;

  return (
    <div className="pt-5 sm:pt-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow text-[11px] font-bold uppercase tracking-[.2em] text-[#F5B544]">
            Digit Socialz shop
          </p>
          <h1 className="section-title mt-1 font-display text-[28px] font-bold tracking-tight text-[#F7F2EE] sm:text-4xl">
            Browse products
          </h1>
          <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-[#B8ABA3]">
            <BoltIcon className="h-3.5 w-3.5 text-[#34D399]" />
            {inStockCount} of {products.length} products in stock · delivered
            automatically after payment
          </p>
        </div>
      </div>

      {/* Pill search + filter */}
      <div className="mt-5 flex gap-2.5">
        <label className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute left-4 top-[13px] h-[18px] w-[18px] text-[#B8ABA3]" />
          <input
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            className="input h-12 w-full rounded-[12px] border-[#2A2320] bg-[#161211] pl-11 pr-12 text-base text-[#F7F2EE] shadow-none placeholder:text-[#B8ABA3] focus:border-[#F97316] focus:shadow-none"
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
              className="absolute inset-y-0 right-1 my-auto grid h-11 w-11 place-items-center rounded-[12px] text-[#B8ABA3] hover:bg-[#1E1917] hover:text-[#F7F2EE] active:scale-[.98]"
            >
              <XIcon className="h-4 w-4" />
            </button>
          )}
        </label>
        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          aria-expanded={filtersOpen}
          aria-controls="shop-filters"
          className={`inline-flex h-12 shrink-0 items-center gap-2 rounded-[12px] border px-4 text-sm font-bold active:scale-[.98] ${
            filtersOpen || inStockOnly || sort !== "featured"
              ? "border-[#F97316]/60 bg-[#1E1917] text-[#FDBA74]"
              : "border-[#2A2320] bg-[#161211] text-[#F7F2EE] hover:border-[#F97316]/60"
          }`}
        >
          <SlidersIcon className="h-[18px] w-[18px]" />
          <span className="hidden sm:inline">Filters</span>
        </button>
      </div>

      {filtersOpen && (
        <div
          id="shop-filters"
          className="card mt-3 flex flex-wrap items-center gap-2.5 rounded-[16px] border-[#2A2320] [background:#161211] p-3.5 shadow-none"
        >
          <select
            className="input h-11 w-auto flex-1 rounded-[12px] border-[#2A2320] bg-[#0B0908] py-0 text-[#F7F2EE] shadow-none focus:border-[#F97316] focus:shadow-none sm:max-w-[220px]"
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
            className={`chip gap-1.5 rounded-full py-2.5 shadow-none active:scale-[.98] ${inStockOnly ? "chip-active border-transparent text-white [background:#F97316]" : "border-[#2A2320] bg-[#1E1917] text-[#B8ABA3] hover:border-[#F97316]/60 hover:text-[#F7F2EE]"}`}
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
              className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-[#F97316] hover:text-[#FDBA74]"
            >
              Clear all
            </button>
          )}
        </div>
      )}

      {/* Category chips */}
      <div
        className="no-scrollbar -mx-3.5 mt-4 flex gap-2 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:px-0"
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
              className={`chip gap-2 rounded-full shadow-none active:scale-[.98] ${
                active
                  ? "chip-active border-transparent text-white [background:#F97316]"
                  : "border-[#2A2320] bg-[#161211] text-[#B8ABA3] hover:border-[#F97316]/60 hover:text-[#F7F2EE]"
              }`}
            >
              <Icon
                className={`h-4 w-4 ${active ? "text-white" : "text-[#F97316]"}`}
              />
              {c === "All" ? "All products" : c}
            </button>
          );
        })}
      </div>

      <p
        className="mt-4 text-[13px] font-medium text-[#B8ABA3]"
        aria-live="polite"
      >
        {results.length} product{results.length === 1 ? "" : "s"}
        {cat !== "All" ? ` in ${cat}` : ""}
        {debouncedQ.trim() ? ` matching “${debouncedQ.trim()}”` : ""}
      </p>

      {results.length === 0 ? (
        <div className="card mt-4 rounded-[16px] border-[#2A2320] [background:#161211] px-6 py-14 text-center shadow-none">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-[12px] border border-[#2A2320] bg-[#1E1917] text-[#F97316]">
            <SearchIcon className="h-5 w-5" />
          </span>
          <p className="mt-4 font-display font-bold text-[#F7F2EE]">
            No products match your search
          </p>
          <p className="mt-1 text-sm text-[#B8ABA3]">
            Try a different name or category.
          </p>
          <button
            className="btn-secondary btn-ghost mt-5 rounded-[12px] border-[#2A2320] bg-[#1E1917] px-6 py-3 font-bold text-[#F7F2EE] shadow-none hover:border-[#F97316]/60 active:scale-[.98]"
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
          {results.map((p) => (
            <ProductCard
              key={p.slug}
              product={p}
              stockCount={stockBySlug[p.slug] ?? 0}
            />
          ))}
        </div>
      )}
    </div>
  );
}
