"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/lib/types";

export function AdminLogin() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();
  return (
    <div className="mx-auto max-w-md py-16">
      <form
        className="card space-y-4 p-6 sm:p-8"
        onSubmit={async (e) => {
          e.preventDefault();
          const res = await fetch("/api/admin/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ password }),
          });
          if (res.ok) router.refresh();
          else {
            const json = await res.json().catch(() => ({}));
            setError(json.error || "Wrong password.");
          }
        }}
      >
        <p className="eyebrow">Admin</p>
        <h1 className="text-2xl font-extrabold tracking-tight text-cream">Admin login</h1>
        <p className="text-sm text-muted">
          Enter the admin password (<code>ADMIN_PASSWORD</code>). On the live
          site, admin stays disabled until that is set in Netlify environment
          variables.
        </p>
        <div>
          <label htmlFor="admin-password" className="label mb-2 block">
            Password
          </label>
          <input
            id="admin-password"
            type="password"
          required
          autoComplete="current-password"
          aria-label="Admin password"
          className="input"
          placeholder="Admin password"
          value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm font-semibold text-error">
            {error}
          </p>
        )}
        <button className="btn-primary w-full py-3">Log in</button>
      </form>
    </div>
  );
}

export function AddStockForm({ products }: { products: Product[] }) {
  const [variantId, setVariantId] = useState(
    products[0]?.variants[0]?.id ?? "",
  );
  const [secrets, setSecrets] = useState("");
  const [msg, setMsg] = useState("");
  const router = useRouter();
  return (
    <form
      className="card space-y-4 p-5 sm:p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        setMsg("");
        const res = await fetch("/api/admin/stock", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ variantId, secrets }),
        });
        const json = await res.json();
        if (res.ok) {
          setMsg(`Added ${json.added} item(s) to stock.`);
          setSecrets("");
          router.refresh();
        } else setMsg(`${json.error}`);
      }}
    >
      <h2 className="text-lg font-extrabold tracking-tight text-cream">
        Add stock (accounts to auto-deliver)
      </h2>
      <div>
        <label htmlFor="stock-variant" className="label mb-2 block">
          Product plan
        </label>
        <select
          id="stock-variant"
          className="input"
        value={variantId}
        onChange={(e) => setVariantId(e.target.value)}
      >
        {products.map((p) => (
          <optgroup key={p.slug} label={p.name}>
            {p.variants.map((v) => (
              <option key={v.id} value={v.id}>
                {p.name} — {v.label}
              </option>
            ))}
          </optgroup>
        ))}
        </select>
      </div>
      <div>
        <label htmlFor="stock-secrets" className="label mb-2 block">
          Accounts to deliver
        </label>
        <textarea
          id="stock-secrets"
        required
        rows={6}
        className="input font-mono text-base"
        value={secrets}
        onChange={(e) => setSecrets(e.target.value)}
        placeholder={
          "Paste accounts here. Separate each account with a line containing only ---\n\nEmail: buyer1@example.com\nPassword: xxxxx\n---\nEmail: buyer2@example.com\nPassword: yyyyy"
        }
        />
      </div>
      <p className="text-xs leading-relaxed text-muted">
        Each block becomes one sellable item, delivered to the buyer's email +
        order page automatically after payment. One single-line code per line
        also works.
      </p>
      {msg && (
        <p role="status" className="rounded-lg border border-line bg-raised px-4 py-3 text-sm font-semibold text-cream">
          {msg}
        </p>
      )}
      <button className="btn-primary">Add to Stock</button>
    </form>
  );
}
