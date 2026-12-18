"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { Product } from "@/lib/types";
import { minPrice, whatsappLink } from "@/lib/data";
import ProductCard from "./ProductCard";
import dynamic from "next/dynamic";

// Lazy sheet: only downloaded when first opened.
const BottomSheet = dynamic(() => import("./BottomSheet"), { ssr: false });
import { useToast } from "./Toast";
import {
  BoltIcon,
  EyeIcon,
  GridIcon,
  HeartIcon,
  PackageIcon,
  SearchIcon,
  SlidersIcon,
  SparklesIcon,
  WalletIcon,
  XIcon,
} from "./icons";

const CATEGORY_ICONS: Record<string, typeof SparklesIcon> = {
  "AI Tools": SparklesIcon,
  Editing: BoltIcon,
  Design: GridIcon,
  Streaming: EyeIcon,
};

/** Wishlist lives on this device only: product slugs in localStorage. */
const WISHLIST_KEY = "ds-wishlist";

const readWishlist = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(
      localStorage.getItem(WISHLIST_KEY) || "[]",
    );
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string")
      : [];
  } catch {
    return [];
  }
};

export default function ShopClient({
  products,
  stockBySlug,
}: {
  products: Product[];
  stockBySlug: Record<string, number>;
}) {
  const toast = useToast();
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
  const paramSort = params.get("sort");
  const [sort, setSort] = useState(["price-asc","price-desc","name"].includes(paramSort ?? "") ? paramSort! : "featured");
  const [inStockOnly, setInStockOnly] = useState(params.get("stock") === "1");
  const [filtersOpen, setFiltersOpen] = useState(false);
  // Render in pages: a large catalog should not build hundreds of
  // cards (and logo images) at once. Filtering still runs over the
  // whole (small, admin-managed) catalog in memory.
  const PAGE_SIZE = 24;
  const [shown, setShown] = useState(PAGE_SIZE);
  const [sheetOpen, setSheetOpen] = useState(false);

  /* Wishlist: loaded after mount (localStorage is client-only, so
     first paint matches the server), kept in sync across tabs. */
  const [savedSlugs, setSavedSlugs] = useState<string[]>([]);
  const [savedOnly, setSavedOnly] = useState(params.get("saved") === "1");
  useEffect(() => {
    setSavedSlugs(readWishlist());
    const onStorage = (e: StorageEvent) => {
      if (e.key === WISHLIST_KEY) setSavedSlugs(readWishlist());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  const savedSet = useMemo(() => new Set(savedSlugs), [savedSlugs]);

  const toggleSave = (product: Product) => {
    const wasSaved = savedSet.has(product.slug);
    const next = wasSaved
      ? savedSlugs.filter((s) => s !== product.slug)
      : [...savedSlugs, product.slug];
    setSavedSlugs(next);
    try {
      localStorage.setItem(WISHLIST_KEY, JSON.stringify(next));
    } catch {
      /* storage full/blocked: the heart still reflects this session */
    }
    toast.success(
      wasSaved
        ? `${product.name} removed from your wishlist.`
        : `${product.name} saved to your wishlist.`,
    );
  };

  const results = useMemo(() => {
    const list = products.filter(
      (p) =>
        (cat === "All" || p.category === cat) &&
        (!savedOnly || savedSet.has(p.slug)) &&
        (!inStockOnly || (stockBySlug[p.slug] ?? 0) > 0) &&
        (p.name + " " + p.tagline + " " + p.category + " " + p.description + " " + p.features.join(" "))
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
  }, [products, cat, savedOnly, savedSet, debouncedQ, sort, inStockOnly, stockBySlug]);

  const hasActiveFilters =
    Boolean(q) || cat !== "All" || inStockOnly || savedOnly || sort !== "featured";
  const clearFilters = () => {
    setQ("");
    setCat("All");
    setInStockOnly(false);
    setSavedOnly(false);
    setSort("featured");
  };

  const filterControls = (
    <>
      <select
        className="input h-11 w-full rounded-full border-line bg-base py-0 text-cream shadow-none focus:border-accent focus:shadow-none sm:w-auto sm:max-w-[220px] sm:flex-1"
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
        className={`chip gap-1.5 rounded-full py-2.5 shadow-none active:scale-[.98] ${
          inStockOnly
            ? "border-transparent bg-inverse font-bold text-on-inverse hover:text-on-inverse"
            : "border-line bg-raised text-muted hover:border-accent/60 hover:text-cream"
        }`}
      >
        In stock only
      </button>
      {hasActiveFilters && (
        <button
          type="button"
          onClick={clearFilters}
          className="inline-flex min-h-11 items-center px-2 text-sm font-bold text-accent hover:text-accent-strong"
        >
          Clear all
        </button>
      )}
    </>
  );

  useEffect(() => {
    if (params.get("filters") === "1") {
      if (window.matchMedia("(max-width: 767px)").matches) setSheetOpen(true);
      else setFiltersOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* Keep filter state in the URL (replaceState, no refetch) so
     opening a product and going back restores the exact view. */
  useEffect(() => {
    const sp = new URLSearchParams();
    if (debouncedQ.trim()) sp.set("q", debouncedQ.trim());
    if (cat !== "All") sp.set("category", cat);
    if (sort !== "featured") sp.set("sort", sort);
    if (inStockOnly) sp.set("stock", "1");
    if (savedOnly) sp.set("saved", "1");
    const qs = sp.toString();
    window.history.replaceState(null, "", qs ? `/shop?${qs}` : "/shop");
  }, [debouncedQ, cat, sort, inStockOnly, savedOnly]);

  useEffect(() => {
    setShown(PAGE_SIZE);
  }, [debouncedQ, cat, sort, inStockOnly, savedOnly]);

  // Count only saved slugs still in the catalogue (a deleted
  // product may linger in localStorage).
  const savedCount = products.filter((p) => savedSet.has(p.slug)).length;
  const inStockCount = products.filter(
    (p) => (stockBySlug[p.slug] ?? 0) > 0,
  ).length;

  const chipCls = (active: boolean) =>
    `chip shrink-0 snap-start gap-2 rounded-full shadow-none active:scale-[.98] ${
      active
        ? "border-transparent bg-inverse font-bold text-on-inverse hover:text-on-inverse"
        : "border-line bg-surface text-muted hover:border-accent/60 hover:text-cream"
    }`;

  return (
    <div className="pt-5 sm:pt-7">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow text-[11px] font-bold uppercase tracking-[.2em] text-accent">
            Digit Socialz shop
          </p>
          <h1 className="mt-1 font-display text-[25px] font-bold tracking-tight text-cream sm:text-[32px]">
            Browse products
          </h1>
          <p className="mt-1.5 flex items-center gap-1.5 text-[13px] font-medium text-muted">
            <BoltIcon className="h-3.5 w-3.5 text-success" />
            {inStockCount} of {products.length} products in stock · delivered
            automatically after payment
          </p>
        </div>
        <Link
          href="/account/wallet"
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-bold text-cream transition-colors duration-150 hover:border-accent/60 active:scale-[.98]"
        >
          <WalletIcon className="h-4 w-4 text-accent" /> Wallet
        </Link>
      </div>

      {/* Pill search + filter */}
      <div className="mt-5 flex min-w-0 max-w-full gap-2.5">
        <label className="relative min-w-0 flex-1">
          <SearchIcon className="pointer-events-none absolute left-4 top-[15px] h-[18px] w-[18px] text-muted" />
          <input
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            className="input h-12 w-full min-w-0 rounded-full border-line bg-surface pl-11 pr-12 text-base text-cream shadow-none placeholder:text-faint focus:border-accent focus:shadow-none"
            placeholder="Search products…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search products"
          />
          {q && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQ("")}
              className="absolute inset-y-0 right-1 my-auto grid h-11 w-11 place-items-center rounded-full text-muted transition-colors duration-150 hover:bg-raised hover:text-cream active:scale-[.98]"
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
          aria-label="Filters"
          aria-expanded={filtersOpen || sheetOpen}
          aria-haspopup="dialog"
          aria-controls="shop-filters"
          className={`inline-flex h-12 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full border px-3 text-sm font-bold transition-colors duration-150 active:scale-[.98] sm:px-4 ${
            filtersOpen || sheetOpen || inStockOnly || sort !== "featured"
              ? "border-accent/60 bg-raised text-accent"
              : "border-line bg-surface text-cream hover:border-accent/60"
          }`}
        >
          <SlidersIcon className="h-[18px] w-[18px]" />
          <span className="hidden min-[480px]:inline">Filters</span>
          {(inStockOnly || sort !== "featured") && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[11px] font-bold text-on-accent">{(inStockOnly ? 1 : 0) + (sort !== "featured" ? 1 : 0)}</span>}
        </button>
      </div>

      {filtersOpen && (
        <div
          id="shop-filters"
          className="mt-3 flex flex-wrap items-center gap-2.5 rounded-[20px] border border-line bg-surface p-3.5"
        >
          {filterControls}
        </div>
      )}

      {/* Category chips + saved, snap-scrolling with icons */}
      <div
        className="no-scrollbar sticky top-[7.75rem] z-20 -mx-1 mt-4 flex max-w-full snap-x gap-2 overflow-x-auto bg-base px-1 py-2 md:top-[4.25rem]"
        role="group"
        aria-label="Filter by category"
      >
        {categories.map((c) => {
          const Icon =
            c === "All" ? GridIcon : (CATEGORY_ICONS[c] ?? PackageIcon);
          const active = cat === c && !savedOnly;
          return (
            <button
              key={c}
              onClick={() => {
                setCat(c);
                setSavedOnly(false);
              }}
              aria-pressed={active}
              className={chipCls(active)}
            >
              <Icon
                className={`h-4 w-4 ${active ? "text-accent-strong" : "text-accent"}`}
              />
              {c === "All" ? "All products" : c}
              <span className="money text-[11px] font-bold opacity-70">{c === "All" ? products.length : products.filter((p) => p.category === c).length}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setSavedOnly((v) => !v)}
          aria-pressed={savedOnly}
          className={chipCls(savedOnly)}
        >
          <HeartIcon
            className={`h-4 w-4 ${savedOnly ? "text-accent-strong [&_path]:fill-current" : "text-accent"}`}
          />
          Saved
          {savedCount > 0 && (
            <span
              className={`money rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                savedOnly
                  ? "bg-on-inverse/15 text-on-inverse"
                  : "bg-tile text-muted"
              }`}
            >
              {savedCount}
            </span>
          )}
        </button>
      </div>

      <p className="mt-4 text-[13px] font-medium text-muted" aria-live="polite">
        {results.length} product{results.length === 1 ? "" : "s"}
        {savedOnly ? " saved" : ""}
        {cat !== "All" && !savedOnly ? ` in ${cat}` : ""}
        {debouncedQ.trim() ? ` matching “${debouncedQ.trim()}”` : ""}
      </p>

      {products.length === 0 ? (
        <div className="mt-4 rounded-[20px] border border-line bg-surface px-6 py-14 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-accent/25 bg-accent/10 text-accent">
            <PackageIcon className="h-5 w-5" />
          </span>
          <p className="mt-4 font-display font-bold text-cream">
            The shelf is empty for a moment
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">
            Restocking is under way. Message us on WhatsApp and we will tell
            you what is coming back first.
          </p>
          <a
            href={whatsappLink(
              "Hello Digit Socialz, what is coming back in stock?",
            )}
            target="_blank"
            rel="noreferrer"
            className="mt-5 inline-flex min-h-11 items-center rounded-full border border-line bg-raised px-6 text-sm font-bold text-cream transition-colors duration-150 hover:border-accent/60 active:scale-[.98]"
          >
            Ask on WhatsApp
          </a>
        </div>
      ) : results.length === 0 ? (
        <div className="mt-4 rounded-[20px] border border-line bg-surface px-6 py-14 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full border border-accent/25 bg-accent/10 text-accent">
            {savedOnly && savedCount === 0 ? (
              <HeartIcon className="h-5 w-5" />
            ) : (
              <SearchIcon className="h-5 w-5" />
            )}
          </span>
          <p className="mt-4 font-display font-bold text-cream">
            {savedOnly && savedCount === 0
              ? "Nothing saved yet"
              : savedOnly
                ? "No saved products match"
                : "No products match your search"}
          </p>
          <p className="mx-auto mt-1 max-w-sm text-sm leading-relaxed text-muted">
            {savedOnly && savedCount === 0
              ? "Tap the heart on any product and it will wait for you here, on this device."
              : "Try a different name, category or filter."}
          </p>
          <button
            type="button"
            className="mt-5 inline-flex min-h-11 items-center rounded-full bg-inverse px-6 text-sm font-bold text-on-inverse transition-opacity duration-150 hover:opacity-90 active:scale-[.98]"
            onClick={clearFilters}
          >
            {savedOnly && savedCount === 0
              ? "Browse all products"
              : "Clear filters"}
          </button>
        </div>
      ) : (
        <div className="mt-3 grid min-w-0 max-w-full grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {results.slice(0, shown).map((p, i) => (
            <ProductCard
              key={p.slug}
              product={p}
              stockCount={stockBySlug[p.slug] ?? 0}
              saved={savedSet.has(p.slug)}
              onToggleSave={toggleSave}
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
            className="inline-flex min-h-11 items-center rounded-full border border-line bg-surface px-6 text-sm font-bold text-cream transition-colors duration-150 hover:border-accent/60 active:scale-[.98]"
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
            className="mt-1 inline-flex min-h-12 w-full items-center justify-center rounded-full bg-accent px-6 text-sm font-bold text-on-accent transition-colors duration-150 hover:bg-accent-strong active:scale-[.98]"
            onClick={() => setSheetOpen(false)}
          >
            Show {results.length} product{results.length === 1 ? "" : "s"}
          </button>
        </div>
      </BottomSheet>
    </div>
  );
}
