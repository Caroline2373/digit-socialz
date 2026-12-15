"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { SearchIcon } from "./icons";

/**
 * Search-led hero field. Signed-in visitors go straight to the shop
 * results; signed-out visitors pass through the sign-in wall first and
 * land on the same results afterwards (via ?next=).
 */
export default function HeroSearch({ locked }: { locked: boolean }) {
  const router = useRouter();
  const [q, setQ] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = q.trim() ? `/shop?q=${encodeURIComponent(q.trim())}` : "/shop";
    router.push(locked ? `/login?next=${encodeURIComponent(target)}&reason=signin` : target);
  };

  return (
    <form onSubmit={submit} role="search" className="mt-7 max-w-xl">
      <label htmlFor="hero-search" className="sr-only">
        Search for a tool or account
      </label>
      <div className="flex overflow-hidden rounded-lg border border-white/20 bg-black/50 shadow-card focus-within:border-flame-500/80 focus-within:ring-4 focus-within:ring-flame-500/15">
        <span className="grid w-12 shrink-0 place-items-center text-zinc-400" aria-hidden="true">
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
          className="min-h-[52px] min-w-0 flex-1 bg-transparent text-base text-white placeholder-zinc-400 outline-none"
        />
        <button
          type="submit"
          className="m-1 shrink-0 rounded-md bg-gradient-to-r from-flame-600 via-flame-500 to-amber-500 px-5 text-sm font-bold text-white transition duration-200 hover:brightness-110 active:scale-[.98]"
        >
          Search
        </button>
      </div>
      <p className="mt-2.5 text-[13px] font-medium text-zinc-400">
        {locked
          ? "Prices and stock open up after a free sign-in — your search will be waiting for you."
          : "Live stock and naira prices, straight from the shelf."}
      </p>
    </form>
  );
}
