"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { SearchIcon } from "./icons";

/**
 * Search-led hero field. Signed-in visitors go straight to the shop
 * results; signed-out visitors pass through the sign-in wall first and
 * land on the same results afterwards (via ?next=).
 *
 * `tone="dark"` is for the always-dark landing hero panel: fixed
 * near-black surface and cream text in both themes. The default
 * theme tone follows the CSS-variable tokens.
 */
export default function HeroSearch({
  locked,
  tone = "theme",
}: {
  locked: boolean;
  tone?: "theme" | "dark";
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const dark = tone === "dark";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = q.trim()
      ? `/shop?q=${encodeURIComponent(q.trim())}`
      : "/shop";
    router.push(
      locked
        ? `/login?next=${encodeURIComponent(target)}&reason=signin`
        : target,
    );
  };

  return (
    <form onSubmit={submit} role="search" className="mt-6 max-w-xl">
      <label htmlFor="hero-search" className="sr-only">
        Search for a tool or account
      </label>
      <div
        className={`flex items-center gap-1 rounded-full border p-1 transition-colors duration-150 focus-within:border-accent ${
          dark
            ? "border-[#3d332e] bg-[#1e1917]"
            : "border-line bg-surface"
        }`}
      >
        <span
          className={`grid w-11 shrink-0 place-items-center ${
            dark ? "text-[#9d8e85]" : "text-faint"
          }`}
          aria-hidden="true"
        >
          <SearchIcon className="h-5 w-5" />
        </span>
        <input
          id="hero-search"
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Try “CapCut”, “ChatGPT” or “Netflix”"
          className={`min-h-12 min-w-0 flex-1 bg-transparent text-base outline-none ${
            dark
              ? "text-[#f7f2ee] placeholder:text-[#9d8e85]"
              : "text-cream placeholder:text-faint"
          }`}
        />
        <button
          type="submit"
          className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-accent px-5 text-sm font-bold text-white transition-colors duration-150 hover:bg-accent-strong active:scale-[.98]"
        >
          Search
        </button>
      </div>
      <p
        className={`mt-2.5 pl-2 text-[13px] font-medium ${
          dark ? "text-[#b8aba3]" : "text-muted"
        }`}
      >
        {locked
          ? "Prices and stock open up after a free sign-in — your search will be waiting for you."
          : "Live stock and naira prices, straight from the shelf."}
      </p>
    </form>
  );
}
