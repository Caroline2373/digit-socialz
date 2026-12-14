"use client";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Product } from "@/lib/types";
import ProductCard from "./ProductCard";

export default function ShopClient({ products, stockBySlug }: { products: Product[]; stockBySlug: Record<string, boolean> }) {
  const categories = ["All", ...new Set(products.map((p) => p.category))];
  const params = useSearchParams();
  const [cat, setCat] = useState(params.get("cat") || "All");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState("popular");

  const results = useMemo(() => {
    let list = products.filter((p) =>
      (cat === "All" || p.category === cat) &&
      (p.name + p.tagline + p.category).toLowerCase().includes(q.toLowerCase()));
    if (sort === "price-asc") list = [...list].sort((a, b) => Math.min(...a.variants.map(v => v.priceNgn)) - Math.min(...b.variants.map(v => v.priceNgn)));
    if (sort === "price-desc") list = [...list].sort((a, b) => Math.min(...b.variants.map(v => v.priceNgn)) - Math.min(...a.variants.map(v => v.priceNgn)));
    if (sort === "popular") list = [...list].sort((a, b) => b.sales - a.sales);
    return list;
  }, [cat, q, sort]);

  return (
    <div className="py-10">
      <h1 className="text-3xl font-extrabold sm:text-4xl">Shop all products</h1>
      <p className="mt-2 text-white/60">Every order is delivered to your email instantly after payment, with warranty.</p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <input className="input flex-1" placeholder="🔍 Search ChatGPT, CapCut, Netflix…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input sm:w-52" value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="popular">Most popular</option>
          <option value="price-asc">Price: low to high</option>
          <option value="price-desc">Price: high to low</option>
        </select>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {categories.map((c) => (
          <button key={c} onClick={() => setCat(c)}
            className={`chip ${cat === c ? "border-violet-400 bg-violet-600 text-white" : "bg-white/5 text-white/70 hover:bg-white/10"}`}>{c}</button>
        ))}
      </div>
      {results.length === 0 ? (
        <p className="card mt-8 p-10 text-center text-white/60">No products match “{q}”. Try another search.</p>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {results.map((p) => <ProductCard key={p.slug} product={p} inStock={!!stockBySlug[p.slug]} />)}
        </div>
      )}
    </div>
  );
}
