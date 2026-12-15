"use client";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Product } from "@/lib/types";
import { minPrice } from "@/lib/data";
import ProductCard from "./ProductCard";
import { BoltIcon, SearchIcon, SlidersIcon, XIcon } from "./icons";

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
  const paramCat = params.get("cat");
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
          <h1 className="text-[28px] font-extrabold tracking-tight text-white sm:text-4xl">
            The <span className="text-flame-400">shelf</span>
          </h1>
          <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-zinc-500">
            <BoltIcon className="h-3.5 w-3.5 text-flame-400" />
            {inStockCount} of {products.length} products in stock · delivered
            automatically after payment
          </p>
        </div>
      </div>

      {/* Pill search + filter */}
      <div className="mt-5 flex gap-2.5">
        <label className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute left-4 top-[13px] h-[18px] w-[18px] text-zinc-500" />
          <input
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            className="h-12 w-full rounded-lg border border-white/[.08] bg-white/[.04] pl-11 pr-12 text-base text-white placeholder-zinc-400 outline-none transition duration-300 focus:border-flame-500/60 focus:bg-white/[.06]"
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
              className="absolute inset-y-0 right-1 my-auto grid h-11 w-11 place-items-center rounded-lg text-zinc-400 transition hover:bg-white/[.06] hover:text-white"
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
          className={`inline-flex h-12 shrink-0 items-center gap-2 rounded-lg border px-4 text-sm font-bold transition duration-300 ${
            filtersOpen || inStockOnly || sort !== "featured"
              ? "border-flame-500/60 bg-flame-500/12 text-flame-300"
              : "border-white/[.08] bg-white/[.04] text-zinc-200 hover:border-flame-500/40"
          }`}
        >
          <SlidersIcon className="h-[18px] w-[18px]" />
          <span className="hidden sm:inline">Filters</span>
        </button>
      </div>

      {filtersOpen && (
        <div
          id="shop-filters"
          className="card mt-3 flex flex-wrap items-center gap-2.5 p-3.5"
        >
          <select
            className="input h-11 w-auto flex-1 rounded-lg py-0 sm:max-w-[220px]"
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
            className={`chip py-2.5 ${inStockOnly ? "chip-active" : ""}`}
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
              className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-flame-400 transition hover:text-flame-300"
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
        {categories.map((c) => (
          <button
            key={c}
            onClick={() => setCat(c)}
            aria-pressed={cat === c}
            className={`chip ${cat === c ? "chip-active" : ""}`}
          >
            {c === "All" ? "All products" : c}
          </button>
        ))}
      </div>

      <p
        className="mt-4 text-[13px] font-medium text-zinc-500"
        aria-live="polite"
      >
        {results.length} product{results.length === 1 ? "" : "s"}
        {cat !== "All" ? ` in ${cat}` : ""}
        {debouncedQ.trim() ? ` matching “${debouncedQ.trim()}”` : ""}
      </p>

      {results.length === 0 ? (
        <div className="card mt-4 px-6 py-14 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-lg bg-flame-500/12 text-flame-400 border border-flame-500/20">
            <SearchIcon className="h-5 w-5" />
          </span>
          <p className="mt-4 font-extrabold text-white">
            No products match your search
          </p>
          <p className="mt-1 text-sm text-zinc-500">
            Try a different name or category.
          </p>
          <button
            className="btn-ghost mt-5"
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
        <div className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-3.5 lg:grid-cols-4">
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
