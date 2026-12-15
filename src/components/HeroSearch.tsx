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
    <form onSubmit={submit} role="search" className="mt-7 max-w-xl">
      <label htmlFor="hero-search" className="sr-only">
        Search for a tool or account
      </label>
      <div className="flex rounded-lg border border-[#4a3f34] bg-[#060505] focus-within:border-[#d56b2a]">
        <span
          className="grid w-12 shrink-0 place-items-center text-zinc-400"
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
          className="min-h-[52px] min-w-0 flex-1 bg-transparent text-base text-white placeholder-zinc-400 outline-none"
        />
        <button
          type="submit"
          className="m-1 shrink-0 rounded-full bg-gradient-to-br from-flame-500 to-flame-700 px-5 text-sm font-bold text-white shadow-flame transition-transform duration-150 active:scale-95"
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
