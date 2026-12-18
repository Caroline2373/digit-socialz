"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, BoltIcon, ReceiptIcon, WalletIcon } from "./icons";
import { motionAllowed } from "./motion";

/**
 * Home promo carousel: three factual service highlights (no
 * invented offers, prices or claims), scroll-snap swipe with a
 * peek of the next card and dot indicators. Scroll handler is
 * rAF-throttled and only updates state when the active slide
 * actually changes. No autoplay — nothing loops. Dot jumps are
 * instant for reduced-motion / low-end devices.
 */
const SLIDES = [
  {
    icon: BoltIcon,
    label: "Automatic delivery",
    title: "Paid, then delivered — no waiting on anybody",
    body: "Pay with Paystack and your login arrives by email and on your order page, day or night.",
    href: "/shop",
    cta: "Browse products",
    card: "border-line bg-surface text-cream",
    sub: "text-muted",
    labelCls: "text-accent",
    iconWrap: "border-line bg-tile text-accent",
    ctaCls: "border-line bg-raised text-cream hover:border-accent/60",
  },
  {
    icon: WalletIcon,
    label: "Digit Socialz wallet",
    title: "Top up once, pay from your balance",
    body: "Fund your wallet ahead of time and check out from your balance, without re-entering card details.",
    href: "/account/wallet",
    cta: "Open my wallet",
    card: "border-transparent bg-inverse text-on-inverse",
    sub: "text-on-inverse/70",
    labelCls: "text-on-inverse/70",
    iconWrap: "border-on-inverse/20 bg-on-inverse/10 text-accent-strong",
    ctaCls:
      "border-on-inverse/25 bg-transparent text-on-inverse hover:border-accent/70",
  },
  {
    icon: ReceiptIcon,
    label: "Your purchases",
    title: "Every login kept where you can re-open it",
    body: "Purchases and delivered accounts stay in your account history, with a copy button beside each delivery.",
    href: "/account/purchases",
    cta: "My purchases",
    card: "border-line bg-surface text-cream",
    sub: "text-muted",
    labelCls: "text-accent",
    iconWrap: "border-line bg-tile text-accent",
    ctaCls: "border-line bg-raised text-cream hover:border-accent/60",
  },
];

const GAP = 12; // matches gap-3 on the track

export default function PromoCarousel({ locked }: { locked: boolean }) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const raf = useRef(0);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const slideStep = () => {
    const el = trackRef.current;
    const first = el?.firstElementChild as HTMLElement | null;
    return first ? first.offsetWidth + GAP : (el?.clientWidth ?? 0);
  };

  const onScroll = () => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      const el = trackRef.current;
      const step = slideStep();
      if (!el || step === 0) return;
      // At the scroll end the last slide may not reach the snap
      // point on wide screens; it is still the active one.
      const atEnd = el.scrollLeft >= el.scrollWidth - el.clientWidth - 2;
      const idx = atEnd
        ? SLIDES.length - 1
        : Math.min(
            SLIDES.length - 1,
            Math.max(0, Math.round(el.scrollLeft / step)),
          );
      setActive((prev) => (prev === idx ? prev : idx));
    });
  };

  const goTo = (i: number) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollTo({
      left: i * slideStep(),
      behavior: motionAllowed() ? "smooth" : "auto",
    });
  };

  const hrefFor = (href: string) =>
    locked
      ? `/login?next=${encodeURIComponent(href)}&reason=signin`
      : href;

  return (
    <section
      aria-label="Store highlights"
      aria-roledescription="carousel"
      className="mt-6"
    >
      <div
        ref={trackRef}
        onScroll={onScroll}
        className="no-scrollbar flex max-w-full snap-x snap-mandatory gap-3 overflow-x-auto pb-1"
      >
        {SLIDES.map(
          ({ icon: Icon, label, title, body, href, cta, card, sub, labelCls, iconWrap, ctaCls }, i) => (
            <article
              key={title}
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${SLIDES.length}: ${label}`}
              className={`flex w-[88%] min-w-0 max-w-full shrink-0 snap-start flex-col rounded-[20px] border p-5 sm:w-[72%] sm:p-6 lg:w-[56%] ${card}`}
            >
              <div className="flex items-center gap-3">
                <span
                  className={`grid h-11 w-11 shrink-0 place-items-center rounded-full border ${iconWrap}`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <p className={`min-w-0 break-words text-[11px] font-bold uppercase tracking-[.18em] ${labelCls}`}>
                  {label}
                </p>
              </div>
              <h2 className="mt-4 min-w-0 break-words font-display text-xl font-bold leading-snug tracking-tight">
                {title}
              </h2>
              <p className={`mt-1.5 min-w-0 max-w-md break-words text-sm leading-relaxed ${sub}`}>
                {body}
              </p>
              <div className="mt-auto pt-5">
                <Link
                  href={hrefFor(href)}
                  className={`inline-flex min-h-11 min-w-0 max-w-full flex-wrap items-center justify-center gap-1.5 rounded-full border px-5 text-center text-sm font-bold transition-colors duration-150 active:scale-[.98] ${ctaCls}`}
                >
                  {cta} <ArrowRightIcon className="h-4 w-4" />
                </Link>
              </div>
            </article>
          ),
        )}
      </div>
      <div className="mt-1 flex items-center justify-center gap-1">
        {SLIDES.map((s, i) => (
          <button
            key={s.title}
            type="button"
            aria-label={`Show highlight ${i + 1}: ${s.label}`}
            aria-current={active === i || undefined}
            onClick={() => goTo(i)}
            className="grid h-11 w-9 place-items-center"
          >
            <span
              aria-hidden="true"
              className={`h-2 w-7 origin-center rounded-full transition-transform duration-200 ${
                active === i ? "scale-x-100 bg-accent" : "scale-x-[.3] bg-line"
              }`}
            />
          </button>
        ))}
      </div>
    </section>
  );
}
