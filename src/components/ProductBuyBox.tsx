"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/lib/types";
import { formatNgn } from "@/lib/data";
import { useCart } from "./CartProvider";
import { BagIcon, BoltIcon, LockIcon, ShieldIcon } from "./icons";
import AsyncButton from "./AsyncButton";
import { useToast } from "./Toast";

export default function ProductBuyBox({
  product,
  stock,
}: {
  product: Product;
  stock: Record<string, number>;
}) {
  const { add } = useCart();
  const router = useRouter();
  const toast = useToast();
  const firstAvailable =
    product.variants.find((v) => (stock[v.id] ?? 0) > 0) ?? product.variants[0];
  const [selected, setSelected] = useState(firstAvailable?.id ?? "");
  const [added, setAdded] = useState(false);
  useEffect(() => {
    if (!added) return;
    const t = setTimeout(() => setAdded(false), 2200);
    return () => clearTimeout(t);
  }, [added]);

  if (product.variants.length === 0)
    return (
      <div className="card rounded-[20px] border-line bg-surface p-5 text-sm font-medium text-muted shadow-none">
        No plans are available right now — check back soon or ask on WhatsApp.
      </div>
    );

  const variant =
    product.variants.find((v) => v.id === selected) ?? product.variants[0];
  const available = (stock[variant.id] ?? 0) > 0;
  const save = variant.compareAtNgn
    ? Math.round((1 - variant.priceNgn / variant.compareAtNgn) * 100)
    : 0;

  return (
    <div className="card rounded-[20px] border-line bg-surface p-5 shadow-none sm:p-6">
      <p className="label font-display text-sm font-bold tracking-tight text-cream">
        Choose your plan
      </p>
      <div
        className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3"
        role="radiogroup"
        aria-label="Plan"
      >
        {product.variants.map((v) => {
          const out = (stock[v.id] ?? 0) === 0;
          const active = variant.id === v.id;
          return (
            <button
              key={v.id}
              role="radio"
              aria-checked={active}
              disabled={out}
              onClick={() => {
                setSelected(v.id);
                setAdded(false);
              }}
              className={`rounded-[14px] border p-3.5 text-left transition-colors duration-150 active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? "border-accent bg-raised"
                  : "border-line bg-base hover:border-accent/60"
              }`}
            >
              <span className="block text-sm font-bold text-cream">
                {v.label}
              </span>
              <span className="money mt-0.5 block text-sm font-bold text-cream">
                {formatNgn(v.priceNgn)}
              </span>
              <span
                className={`mt-1 block text-[11px] font-semibold ${out ? "text-error" : "text-success"}`}
              >
                {out ? "Sold out" : `${stock[v.id]} in stock`}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-6 flex flex-wrap items-end gap-x-3 gap-y-1">
        <p
          key={variant.id}
          className="money text-[32px] font-extrabold tracking-tight text-cream"
        >
          {formatNgn(variant.priceNgn)}
        </p>
        {variant.compareAtNgn && (
          <p className="money pb-1.5 text-sm font-medium text-muted line-through">
            {formatNgn(variant.compareAtNgn)}
          </p>
        )}
        {save > 0 && (
          <span className="badge mb-1.5 rounded-full border border-pending/40 bg-raised px-2.5 py-1 text-xs font-bold text-pending">
            Save {save}%
          </span>
        )}
      </div>
      <p
        className={`mt-2 inline-flex items-center gap-1.5 text-sm font-semibold ${available ? "text-success" : "text-error"}`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${available ? "bg-success" : "bg-error"}`}
        />
        {available
          ? "In stock — delivered to your email instantly"
          : "Sold out — check back soon or ask on WhatsApp"}
      </p>

      <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
        <button
          disabled={!available}
          className="btn-primary rounded-[14px] py-3.5 text-[15px] shadow-none bg-accent hover:bg-accent-strong active:scale-[.98] disabled:bg-raised"
          onClick={() => {
            add(variant.id);
            router.push("/checkout");
          }}
        >
          <BoltIcon className="h-4 w-4" /> Buy now
        </button>
        <AsyncButton
          disabled={!available}
          success={added}
          successLabel="Added to bag"
          className="btn-secondary btn-ghost rounded-[14px] border-line bg-raised py-3.5 text-[15px] font-bold text-cream shadow-none hover:border-accent/60 active:scale-[.98] disabled:opacity-50"
          onClick={() => {
            add(variant.id);
            setAdded(true);
            toast.success(`${product.name} (${variant.label}) added to your bag.`);
          }}
        >
          <BagIcon className="h-4 w-4" /> Add to bag
        </AsyncButton>
      </div>

      <ul className="mt-5 space-y-2.5 border-t border-line pt-4 text-sm text-muted">
        <li className="flex gap-2">
          <BoltIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />{" "}
          {product.deliveryNote}
        </li>
        <li className="flex gap-2">
          <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" />{" "}
          {product.warrantyDays}-day replacement warranty
        </li>
        <li className="flex gap-2">
          <LockIcon className="mt-0.5 h-4 w-4 shrink-0 text-accent" /> Secure
          payment via Paystack (card / transfer)
        </li>
      </ul>
    </div>
  );
}
