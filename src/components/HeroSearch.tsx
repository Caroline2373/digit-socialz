"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { SearchIcon } from "./icons";

/**
 * Search-led hero field. Signed-in visitors go straight to the shop
 * results; signed-out visitors pass through the sign-in wall first and
 * land on the same results afterwards (via ?next=).
 *
 * `tone` is kept for API compatibility with existing callers but
 * ignored: the field always follows the active theme tokens, so
 * it never sits as a fixed dark panel inside a light page (or
 * the reverse).
 */
export default function HeroSearch({
  locked,
  tone: _tone = "theme",
}: {
  locked: boolean;
  tone?: "theme" | "dark";
}) {
  const router = useRouter();
  const [q, setQ] = useState("");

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
    <form onSubmit={submit} role="search" className="mt-6 w-full min-w-0 max-w-xl">
      <label htmlFor="hero-search" className="sr-only">
        Search for a tool or account
      </label>
      <div className="flex min-w-0 max-w-full items-center gap-1 rounded-full border border-line bg-surface p-1 transition-colors duration-150 focus-within:border-accent">
        <span
          className="grid w-11 shrink-0 place-items-center text-faint"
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
          placeholder="Search tools…"
          className="min-h-12 min-w-0 flex-1 bg-transparent text-base text-cream outline-none placeholder:text-faint"
        />
        <button
          type="submit"
          className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-accent px-4 text-sm font-bold text-on-accent transition-colors duration-150 hover:bg-accent-strong active:scale-[.98]"
        >
          Search
        </button>
      </div>
      <p className="mt-2.5 min-w-0 break-words pl-2 text-[13px] font-medium text-muted">
        {locked
          ? "Prices and stock open up after a free sign-in — your search will be waiting for you."
          : "Live stock and naira prices, straight from the shelf."}
      </p>
    </form>
  );
}
