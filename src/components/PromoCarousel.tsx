"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, BoltIcon, ReceiptIcon, WalletIcon } from "./icons";

/**
 * Home promo carousel: three factual service highlights (no
 * invented offers, prices or claims), scroll-snap swipe with
 * dot indicators. Scroll handler is rAF-throttled and only
 * updates state when the active slide actually changes.
 * No autoplay — nothing loops.
 */
const SLIDES = [
  {
    icon: BoltIcon,
    title: "Delivered automatically",
    body: "Pay with Paystack and your login arrives by email and on your order page — day or night.",
    href: "/shop",
    cta: "Browse products",
  },
  {
    icon: WalletIcon,
    title: "Top up once, pay in one tap",
    body: "Fund your Digit Socialz wallet and check out from your balance, without re-entering card details.",
    href: "/account/wallet",
    cta: "Open my wallet",
  },
  {
    icon: ReceiptIcon,
    title: "Every login kept safe",
    body: "Your purchases and delivered accounts stay in your account history, ready to re-open anytime.",
    href: "/account",
    cta: "My purchases",
  },
];

export default function PromoCarousel({ locked }: { locked: boolean }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const raf = useRef(0);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const onScroll = () => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const el = trackRef.current;
      if (!el || el.clientWidth === 0) return;
      const idx = Math.round(el.scrollLeft / el.clientWidth);
      setActive((prev) => (prev === idx ? prev : idx));
    });
  };

  const goTo = (i: number) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth, behavior: "smooth" });
  };

  const hrefFor = (href: string) =>
    locked && href !== "/shop"
      ? `/login?next=${encodeURIComponent(href)}&reason=signin`
      : locked
        ? "/login?next=/shop&reason=signin"
        : href;

  return (
    <section aria-label="Store highlights" className="mt-5">
      <div
        ref={trackRef}
        onScroll={onScroll}
        className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto rounded-[20px]"
      >
        {SLIDES.map(({ icon: Icon, title, body, href, cta }) => (
          <article
            key={title}
            className="w-full shrink-0 snap-start rounded-[20px] border border-line bg-surface p-5 sm:p-6"
          >
            <span className="grid h-11 w-11 place-items-center rounded-[14px] border border-line bg-raised text-accent">
              <Icon className="h-5 w-5" />
            </span>
            <h2 className="mt-3 font-display text-lg font-bold tracking-tight text-cream">
              {title}
            </h2>
            <p className="mt-1 max-w-md text-sm leading-relaxed text-muted">
              {body}
            </p>
            <Link
              href={hrefFor(href)}
              className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-accent hover:text-flame-300"
            >
              {cta} <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </article>
        ))}
      </div>
      <div className="mt-3 flex items-center justify-center gap-1.5">
        {SLIDES.map((s, i) => (
          <button
            key={s.title}
            type="button"
            aria-label={`Show highlight ${i + 1}: ${s.title}`}
            aria-current={active === i || undefined}
            onClick={() => goTo(i)}
            className="grid h-11 w-8 place-items-center"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-6 rounded-full transition duration-200 ${
                active === i ? "scale-x-100 bg-accent" : "scale-x-[.33] bg-line"
              }`}
            />
          </button>
        ))}
      </div>
    </section>
  );
}
