"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";

// Lazy sheet: only downloaded when first opened.
const BottomSheet = dynamic(() => import("./BottomSheet"), { ssr: false });
import { ChatIcon, ChevronRightIcon, HeadsetIcon, ReceiptIcon } from "./icons";
import { TELEGRAM_SUPPORT_DISPLAY, telegramSupportLink } from "@/lib/data";
import { useHeaderState } from "./HeaderBootstrap";
import { fetchWithTimeout } from "./fetchWithTimeout";

/**
 * Floating support button + menu. Ticket-first: customers raise a
 * complaint on the website, track an existing ticket, or use
 * Telegram as the secondary channel. Headset icon, themed sheet,
 * transform/opacity motion only (Chrome Android safe).
 */
export default function SupportLauncher() {
  const [open, setOpen] = useState(false);
  const [ref, setRef] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  // Unread badge comes from the shared header bootstrap — this
  // launcher no longer fires its own support-list fetch.
  const { supportUnread: unread } = useHeaderState();
  /* Batch 3: scroll-aware float — tucks away while scrolling down
     past the fold so it never covers CTAs, returns on scroll up.
     Never hides with unread replies waiting. Transform/opacity
     only (Chrome Android safe). */
  const [tucked, setTucked] = useState(false);
  const lastY = useRef(0);
  useEffect(() => {
    lastY.current = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        const y = window.scrollY;
        if (y < 240 || y < lastY.current - 8) setTucked(false);
        else if (y > lastY.current + 8) setTucked(true);
        lastY.current = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  const hidden = tucked && unread === 0 && !open;

  async function track(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await fetchWithTimeout("/api/support/tickets/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ref: ref.trim(), email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not check that ticket.");
      setMsg(
        data.message ||
          "If that ticket matches the email, we have sent its private link to your inbox.",
      );
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Could not check that ticket.");
    } finally {
      setBusy(false);
    }
  }

  const row =
    "flex min-h-12 w-full min-w-0 items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3.5 text-left text-sm font-semibold text-cream transition duration-150 hover:border-accent/60 active:scale-[.99]";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={unread > 0 ? `Open support menu, ${unread} unread replies` : "Open support menu"}
        aria-haspopup="dialog"
        aria-hidden={hidden}
        tabIndex={hidden ? -1 : undefined}
        className={`fixed bottom-[calc(16px+env(safe-area-inset-bottom))] right-4 z-40 flex h-12 min-w-12 items-center justify-center gap-2 rounded-lg bg-accent px-3 text-on-accent  transition duration-200 hover:bg-accent-strong active:scale-95 md:bottom-6 md:right-6 md:h-[52px] md:min-w-[52px] md:px-3.5 ${hidden ? "pointer-events-none translate-y-3 opacity-0" : "translate-y-0 opacity-100"}`}
      >
        <span className="relative shrink-0">
          <HeadsetIcon className="h-6 w-6" />
          {unread > 0 && (
            <span className="absolute -right-2 -top-2 grid h-5 min-w-5 place-items-center rounded-full border-2 border-base bg-error px-0.5 text-xs font-extrabold text-on-error">{unread}</span>
          )}
        </span>
        <span className="hidden text-sm font-bold sm:inline">Support</span>
      </button>

      <BottomSheet open={open} onClose={() => setOpen(false)} title="Support">
        <div className="space-y-2.5">
          <Link href="/account/support" onClick={() => setOpen(false)} className={row}>
            <HeadsetIcon className="h-5 w-5 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              My support tickets
              {unread > 0 && (
                <span className="block text-xs font-medium text-muted">
                  {unread} unread {unread === 1 ? "reply" : "replies"}
                </span>
              )}
            </span>
            {unread > 0 && <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-xl bg-accent px-1 text-xs font-extrabold text-on-accent">{unread}</span>}
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-faint" />
          </Link>
          <Link href="/contact" onClick={() => setOpen(false)} className={row}>
            <HeadsetIcon className="h-5 w-5 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              Raise a support ticket
            </span>
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-faint" />
          </Link>
          <a
            href={telegramSupportLink("Hi Digit Socialz! I need support.")}
            target="_blank"
            rel="noreferrer"
            className={row}
          >
            <ChatIcon className="h-5 w-5 shrink-0 text-accent" />
            <span className="min-w-0 flex-1">
              Chat on Telegram
              <span className="block text-xs font-medium text-muted">
                {TELEGRAM_SUPPORT_DISPLAY}
              </span>
            </span>
            <ChevronRightIcon className="h-4 w-4 shrink-0 text-faint" />
          </a>
        </div>

        <p className="section-label mt-6">Track my ticket</p>
        <form onSubmit={track} className="mt-3 space-y-2.5">
          <div>
            <label className="mb-1.5 block text-sm font-bold text-cream" htmlFor="track-ticket-ref">
              Ticket reference
            </label>
            <input
              id="track-ticket-ref"
              className="input"
              value={ref}
              onChange={(e) => setRef(e.target.value)}
              placeholder="e.g. TKT-XXXXXX"
              autoComplete="off"
              required
              maxLength={40}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-bold text-cream" htmlFor="track-ticket-email">
              Email used on the ticket
            </label>
            <input
              id="track-ticket-email"
              className="input"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </div>
          {err && <p className="field-error" role="alert">{err}</p>}
          {msg && (
            <p className="text-sm font-semibold text-success" role="status">
              {msg}
            </p>
          )}
          <button type="submit" className="btn-secondary w-full" disabled={busy}>
            <ReceiptIcon className="h-4 w-4" />
            {busy ? "Checking…" : "Email me my ticket link"}
          </button>
        </form>
      </BottomSheet>
    </>
  );
}
