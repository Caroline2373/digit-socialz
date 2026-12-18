"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/lib/types";
import { CATEGORIES, formatNgn } from "@/lib/data";
import ProductLogo from "./ProductLogo";
import ProductLogoField from "./ProductLogoField";
import { XIcon } from "./icons";

/**
 * Admin product manager: create / edit / deactivate / delete products,
 * edit plans + prices anytime. Saves via /api/admin/products and the
 * storefront (home/shop/product pages) reflects changes immediately.
 */

interface VariantDraft {
  id?: string;
  label: string;
  durationDays: string;
  priceNgn: string;
  compareAtNgn: string;
  active: boolean;
}
interface Draft {
  slug?: string;
  name: string;
  category: string;
  tagline: string;
  description: string;
  features: string;
  logoUrl: string | null;
  badge: string;
  rating: string;
  sales: string;
  warrantyDays: string;
  deliveryNote: string;
  active: boolean;
  featured: boolean;
  variants: VariantDraft[];
}

const blankDraft = (): Draft => ({
  name: "",
  category: "AI Tools",
  tagline: "",
  description: "",
  features: "Delivered to your email instantly\nReplacement warranty included",
  logoUrl: null,
  badge: "",
  rating: "5.0",
  sales: "0",
  warrantyDays: "30",
  deliveryNote: "Delivered to your email instantly after payment.",
  active: true,
  featured: false,
  variants: [
    {
      label: "1 Month",
      durationDays: "30",
      priceNgn: "",
      compareAtNgn: "",
      active: true,
    },
  ],
});

const toDraft = (p: Product): Draft => ({
  slug: p.slug,
  name: p.name,
  category: p.category,
  tagline: p.tagline,
  description: p.description,
  features: p.features.join("\n"),
  logoUrl: p.logoUrl ?? null,
  badge: p.badge ?? "",
  rating: String(p.rating),
  sales: String(p.sales),
  warrantyDays: String(p.warrantyDays),
  deliveryNote: p.deliveryNote,
  active: p.active,
  featured: p.featured,
  variants: p.variants.map((v) => ({
    id: v.id,
    label: v.label,
    durationDays: String(v.durationDays),
    priceNgn: String(v.priceNgn),
    compareAtNgn: v.compareAtNgn ? String(v.compareAtNgn) : "",
    active: v.active,
  })),
});

export default function ProductManager({
  initialProducts,
  stock,
}: {
  initialProducts: Product[];
  stock: Record<string, number>;
}) {
  const [products, setProducts] = useState(initialProducts);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  // Render in pages so a large catalog does not build every row at once.
  const [shown, setShown] = useState(25);
  const router = useRouter();

  async function refresh() {
    const res = await fetch("/api/admin/products");
    if (res.ok) setProducts((await res.json()).products);
    router.refresh(); // update stats/stock form/storefront data
  }

  async function call(url: string, method: string, body?: unknown) {
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Something went wrong");
      return json;
    } finally {
      setBusy(false);
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const payload = {
      ...draft,
      rating: Number(draft.rating),
      sales: Number(draft.sales),
      warrantyDays: Number(draft.warrantyDays),
      variants: draft.variants.map((v) => ({
        id: v.id,
        label: v.label,
        durationDays: Number(v.durationDays),
        priceNgn: Number(v.priceNgn),
        compareAtNgn: v.compareAtNgn ? Number(v.compareAtNgn) : undefined,
        active: v.active,
      })),
    };
    try {
      const saved = draft.slug
        ? await call(`/api/admin/products/${draft.slug}`, "PUT", payload)
        : await call("/api/admin/products", "POST", payload);
      // Logo uploaded but not persisted = product-logo.sql not run yet.
      const logoPending =
        Boolean(draft.logoUrl) && !saved?.product?.logoUrl;
      setMsg(
        logoPending
          ? `Saved "${draft.name}", but the logo was not stored yet — run supabase/product-logo.sql in Supabase, then save this product again.`
          : `Saved "${draft.name}" — the shop now shows the updated product/prices.`,
      );
      setDraft(null);
      await refresh();
    } catch (err) {
      setMsg(`${err instanceof Error ? err.message : "Failed"}`);
    }
  }

  async function toggle(p: Product, field: "active" | "featured") {
    try {
      await call(`/api/admin/products/${p.slug}`, "PATCH", {
        [field]: !p[field],
      });
      setMsg(
        `${p.name} is now ${field === "active" ? (p.active ? "hidden from the shop" : "live in the shop") : p.featured ? "unfeatured" : "featured on the home page"}.`,
      );
      await refresh();
    } catch (err) {
      setMsg(`${err instanceof Error ? err.message : "Failed"}`);
    }
  }

  async function remove(p: Product) {
    if (
      !confirm(
        `Delete "${p.name}" permanently? Its unsold stock will also be removed. To hide it temporarily instead, use Deactivate.`,
      )
    )
      return;
    try {
      await call(`/api/admin/products/${p.slug}`, "DELETE");
      setMsg(`Deleted "${p.name}".`);
      if (draft?.slug === p.slug) setDraft(null);
      await refresh();
    } catch (err) {
      setMsg(`${err instanceof Error ? err.message : "Failed"}`);
    }
  }

  const set = (patch: Partial<Draft>) =>
    setDraft((d) => (d ? { ...d, ...patch } : d));
  const setVariant = (i: number, patch: Partial<VariantDraft>) =>
    setDraft((d) =>
      d
        ? {
            ...d,
            variants: d.variants.map((v, n) =>
              n === i ? { ...v, ...patch } : v,
            ),
          }
        : d,
    );

  return (
    <section className="card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-extrabold text-cream">Products &amp; prices</h2>
          <p className="admin-help">What customers see in the shop. Edit prices, hide or feature items — changes show immediately. New plans start with 0 stock; add accounts in Stock below.</p>
        </div>
        <button
          className="btn-primary"
          onClick={() => {
            setDraft(blankDraft());
            setMsg("");
          }}
        >
          New product
        </button>
      </div>
      {msg && (
        <p className="mt-4 rounded-lg border border-line bg-raised px-4 py-3 text-sm font-semibold text-cream">
          {msg}
        </p>
      )}

      <div className="mt-3 space-y-2">
        {products.slice(0, shown).map((p) => (
          <div
            key={p.slug}
            className={`admin-row bg-base/40 ${p.active ? "" : "opacity-70"}`}
          >
            <div className="flex flex-wrap items-center gap-3">
              <ProductLogo
                name={p.name}
                logoUrl={p.logoUrl}
                size="sm"
                className="h-11 w-11"
              />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-cream">
                  {p.name}{" "}
                  {!p.active && (
                    <span className="badge status-error inline-flex items-center rounded-full border border-error/30 bg-error/10 px-2 py-0.5 text-[11px] font-bold text-error">
                      HIDDEN
                    </span>
                  )}{" "}
                  {p.featured && (
                    <span className="badge status-pending inline-flex items-center rounded-full border border-pending/30 bg-pending/10 px-2 py-0.5 text-[11px] font-bold text-pending">
                      FEATURED
                    </span>
                  )}
                </p>
                <p className="text-xs text-muted">
                  {p.category} · /product/{p.slug}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 text-sm">
                <button
                  className="btn-ghost px-3 py-1.5"
                  disabled={busy}
                  onClick={() => setDraft(toDraft(p))}
                >
                  Edit
                </button>
                <button
                  className="btn-ghost px-3 py-1.5"
                  disabled={busy}
                  onClick={() => toggle(p, "featured")}
                >
                  {p.featured ? "Unfeature" : "Feature"}
                </button>
                <button
                  className="btn-ghost px-3 py-1.5"
                  disabled={busy}
                  onClick={() => toggle(p, "active")}
                >
                  {p.active ? "Deactivate" : "Activate"}
                </button>
                <button
                  className="inline-flex min-h-11 items-center rounded-lg border border-error/30 bg-error/10 px-3 py-1.5 font-semibold text-error transition-colors duration-150 hover:bg-error/20"
                  disabled={busy}
                  onClick={() => remove(p)}
                >
                  Delete
                </button>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2 text-xs">
              {p.variants.map((v) => (
                <span
                  key={v.id}
                  className={`money rounded-full border border-line px-2.5 py-1 font-semibold ${v.active ? "bg-raised text-cream/85" : "bg-base text-muted line-through"}`}
                >
                  {v.label}: {formatNgn(v.priceNgn)}
                  {v.compareAtNgn
                    ? ` (was ${formatNgn(v.compareAtNgn)})`
                    : ""}{" "}
                  · stock {stock[v.id] ?? 0}
                  {(stock[v.id] ?? 0) <= 2 && v.active ? " (low)" : ""}
                </span>
              ))}
            </div>
          </div>
        ))}
        {products.length > shown && (
          <div className="pt-1 text-center">
            <button
              type="button"
              className="btn-ghost px-6 py-3"
              onClick={() => setShown((n) => n + 25)}
            >
              Show more products ({products.length - shown} more)
            </button>
          </div>
        )}
        {products.length === 0 && (
          <p className="text-muted">
            No products yet — click “New product” to add your first one.
          </p>
        )}
      </div>

      {draft && (
        <form
          onSubmit={save}
          className="admin-panel space-y-3 bg-raised"
        >
          <h3 className="font-extrabold text-cream">
            {draft.slug ? `Edit ${draft.name}` : "New product"}
          </h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-bold text-cream">
              Product name *<span className="admin-help block">Name customers see in the shop.</span>
              <input
                required
                className="input mt-1.5"
                placeholder="e.g. CapCut Pro"
                value={draft.name}
                onChange={(e) => set({ name: e.target.value })}
              />
            </label>
            <label className="text-sm font-bold text-cream">
              Category *<span className="admin-help block">Shop group, e.g. AI Tools.</span>
              <input
                required
                className="input mt-1.5"
                list="ds-categories"
                placeholder="AI Tools"
                value={draft.category}
                onChange={(e) => set({ category: e.target.value })}
              />
              <datalist id="ds-categories">
                {CATEGORIES.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
          </div>
          {draft.slug && (
            <p className="text-xs text-muted">
              Link: /product/{draft.slug} (fixed, so shared links never break)
            </p>
          )}
          <label className="block text-sm font-bold text-cream">
            Tagline<span className="admin-help block">One short selling line on the product card.</span>
            <input
              className="input mt-1.5"
              placeholder="One-line selling point shown on cards"
              value={draft.tagline}
              onChange={(e) => set({ tagline: e.target.value })}
            />
          </label>
          <label className="block text-sm font-bold text-cream">
            Description<span className="admin-help block">Full details on the product page.</span>
            <textarea
              rows={3}
              className="input mt-1.5"
              value={draft.description}
              onChange={(e) => set({ description: e.target.value })}
            />
          </label>
          <label className="block text-sm font-bold text-cream">
            What you get (one per line)<span className="admin-help block">Bullet points buyers read before paying.</span>
            <textarea
              rows={4}
              className="input mt-1.5"
              value={draft.features}
              onChange={(e) => set({ features: e.target.value })}
            />
          </label>
          <ProductLogoField
            name={draft.name}
            slug={draft.slug}
            logoUrl={draft.logoUrl}
            onChange={(logoUrl) => set({ logoUrl })}
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="text-sm font-bold text-cream">
              Badge (optional)<span className="admin-help block">Small label, e.g. Best Seller.</span>
              <input
                className="input mt-1.5"
                placeholder="Best Seller"
                value={draft.badge}
                onChange={(e) => set({ badge: e.target.value })}
              />
            </label>
            <label className="text-sm font-bold text-cream">
              Warranty (days)<span className="admin-help block">How long you guarantee it works.</span>
              <input
                type="number"
                min="0"
                className="input mt-1.5"
                value={draft.warrantyDays}
                onChange={(e) => set({ warrantyDays: e.target.value })}
              />
            </label>
            <label className="text-sm font-bold text-cream">
              Rating (0–5)<span className="admin-help block">Stars shown to customers.</span>
              <input
                type="number"
                min="0"
                max="5"
                step="0.1"
                className="input mt-1.5"
                value={draft.rating}
                onChange={(e) => set({ rating: e.target.value })}
              />
            </label>
            <label className="text-sm font-bold text-cream">
              Sales count shown<span className="admin-help block">Number displayed on the card.</span>
              <input
                type="number"
                min="0"
                className="input mt-1.5"
                value={draft.sales}
                onChange={(e) => set({ sales: e.target.value })}
              />
            </label>
          </div>
          <label className="block text-sm font-bold text-cream">
            Delivery info<span className="admin-help block">How/when the buyer receives it.</span>
            <input
              className="input mt-1.5"
              value={draft.deliveryNote}
              onChange={(e) => set({ deliveryNote: e.target.value })}
            />
          </label>
          <div className="flex flex-wrap gap-5 text-sm font-semibold">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.active}
                onChange={(e) => set({ active: e.target.checked })}
              />
              Active (visible in shop)
            </label>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={draft.featured}
                onChange={(e) => set({ featured: e.target.checked })}
              />
              Featured on home page
            </label>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <h4 className="font-extrabold text-cream">Plans &amp; prices (₦) *</h4>
              <button
                type="button"
                className="btn-ghost px-3 py-1.5 text-sm"
                onClick={() =>
                  set({
                    variants: [
                      ...draft.variants,
                      {
                        label: "3 Months",
                        durationDays: "90",
                        priceNgn: "",
                        compareAtNgn: "",
                        active: true,
                      },
                    ],
                  })
                }
              >
                Add plan
              </button>
            </div>
            <div className="mt-3 space-y-3">
              {draft.variants.map((v, i) => (
                <div
                  key={i}
                  className="grid items-end gap-2 rounded-2xl border border-line bg-surface p-3 sm:grid-cols-[1fr_90px_120px_120px_auto]"
                >
                  <label className="text-xs font-bold text-cream/85">
                    Plan label
                    <input
                      required
                      className="input mt-1"
                      placeholder="1 Month"
                      value={v.label}
                      onChange={(e) => setVariant(i, { label: e.target.value })}
                    />
                  </label>
                  <label className="text-xs font-bold text-cream/85">
                    Days
                    <input
                      type="number"
                      min="0"
                      className="input mt-1"
                      value={v.durationDays}
                      onChange={(e) =>
                        setVariant(i, { durationDays: e.target.value })
                      }
                    />
                  </label>
                  <label className="text-xs font-bold text-cream/85">
                    Price ₦ *
                    <input
                      required
                      type="number"
                      min="0"
                      step="1"
                      className="input mt-1"
                      placeholder="3500"
                      value={v.priceNgn}
                      onChange={(e) =>
                        setVariant(i, { priceNgn: e.target.value })
                      }
                    />
                  </label>
                  <label className="text-xs font-bold text-cream/85">
                    Was ₦ (optional)
                    <input
                      type="number"
                      min="0"
                      step="1"
                      className="input mt-1"
                      placeholder="6000"
                      value={v.compareAtNgn}
                      onChange={(e) =>
                        setVariant(i, { compareAtNgn: e.target.value })
                      }
                    />
                  </label>
                  <div className="flex items-center gap-2 pb-1 text-xs font-semibold">
                    <span className="text-muted">
                      stock {v.id ? (stock[v.id] ?? 0) : 0}
                    </span>
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={v.active}
                        onChange={(e) =>
                          setVariant(i, { active: e.target.checked })
                        }
                      />{" "}
                      on
                    </label>
                    <button
                      type="button"
                      aria-label="Remove plan"
                      className="text-error"
                      onClick={() =>
                        set({
                          variants: draft.variants.filter((_, n) => n !== i),
                        })
                      }
                    >
                      <XIcon className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">
              Removing a plan also removes its unsold stock. Price changes apply
              to new orders immediately.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button disabled={busy} className="btn-primary">
              {busy
                ? "Saving…"
                : draft.slug
                  ? "Save changes"
                  : "Create product"}
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => setDraft(null)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
