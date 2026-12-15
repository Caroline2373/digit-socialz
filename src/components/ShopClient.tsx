"use client";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Product } from "@/lib/types";
import { minPrice } from "@/lib/data";
import ProductCard from "./ProductCard";
import { SearchIcon } from "./icons";

export default function ShopClient({ products, stockBySlug }: { products: Product[]; stockBySlug: Record<string, boolean> }) {
  const categories = ["All", ...new Set(products.map((p) => p.category))];
  const params = useSearchParams();
  const initialCat = params.get("cat");
  const [cat, setCat] = useState(initialCat && categories.includes(initialCat) ? initialCat : "All");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("featured");

  const results = useMemo(() => {
    const list = products.filter((p) =>
      (cat === "All" || p.category === cat) &&
      (p.name + " " + p.tagline + " " + p.category).toLowerCase().includes(q.trim().toLowerCase()));
    if (sort === "price-asc") return [...list].sort((a, b) => minPrice(a) - minPrice(b));
    if (sort === "price-desc") return [...list].sort((a, b) => minPrice(b) - minPrice(a));
    if (sort === "name") return [...list].sort((a, b) => a.name.localeCompare(b.name));
    return [...list].sort((a, b) => Number(b.featured) - Number(a.featured));
  }, [products, cat, q, sort]);

  return (
    <div className="py-10 sm:py-12">
      <p className="eyebrow">Catalog</p>
      <h1 className="mt-1.5 text-3xl font-bold tracking-tight text-zinc-950">Shop all products</h1>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-500 sm:text-base">
        Every order is delivered to your email and order page automatically after payment, with a replacement warranty.
      </p>

      <div className="mt-7 flex flex-col gap-3 sm:flex-row">
        <label className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-zinc-400" />
          <input className="input pl-10" placeholder="Search products…" value={q}
                 onChange={(e) => setQ(e.target.value)} aria-label="Search products" />
        </label>
        <select className="input sm:w-52" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort products">
          <option value="featured">Featured</option>
          <option value="price-asc">Price: low to high</option>
          <option value="price-desc">Price: high to low</option>
          <option value="name">Name A–Z</option>
        </select>
      </div>

      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by category">
        {categories.map((c) => (
          <button key={c} onClick={() => setCat(c)} aria-pressed={cat === c}
            className={`chip ${cat === c ? "border-zinc-950 bg-zinc-950 font-semibold text-white" : ""}`}>{c}</button>
        ))}
      </div>

      <p className="mt-5 text-sm text-zinc-500">
        {results.length} product{results.length === 1 ? "" : "s"}{cat !== "All" ? ` in ${cat}` : ""}
      </p>

      {results.length === 0 ? (
        <div className="card mt-4 px-6 py-14 text-center">
          <p className="font-semibold text-zinc-950">No products match your search</p>
          <p className="mt-1 text-sm text-zinc-500">Try a different name or category.</p>
          <button className="btn-ghost mt-5" onClick={() => { setQ(""); setCat("All"); }}>Clear filters</button>
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3">
          {results.map((p) => <ProductCard key={p.slug} product={p} inStock={!!stockBySlug[p.slug]} />)}
        </div>
      )}
    </div>
  );
}
