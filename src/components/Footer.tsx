"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SITE_NAME, WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";
import { BoltIcon, ShieldIcon } from "./icons";
import dynamic from "next/dynamic";

// Lazy: the support float + sheet load after first paint,
// never blocking the page (it is a floating button only).
const SupportLauncher = dynamic(() => import("./SupportLauncher"), {
  ssr: false,
});
import { useHeaderState } from "./HeaderBootstrap";
import { LogoLockup } from "./LogoMark";

/**
 * Fully themed footer (design tokens only, both themes): link
 * columns first, then the large Digit Socialz logo along the
 * bottom, clear of the mobile tab bar. The support float is
 * hidden on wallet / checkout / cart so it never covers actions.
 */
const FLOAT_HIDDEN = ["/account/wallet", "/checkout", "/cart"];

export default function Footer() {
  const pathname = usePathname();
  const { loaded, email, authHint } = useHeaderState();
  // Guest portfolio landing: no bottom-nav clearance, no support
  // float over the marketing page, no account-app links.
  const guestLanding = pathname === "/" && !email && (loaded || !authHint);
  // Guests go straight to login (with next) instead of bouncing
  // through the members-only shop redirect.
  const shopHref = (path: string) =>
    loaded && !email
      ? `/login?next=${encodeURIComponent(path)}&reason=signin`
      : path;
  const hideFloat = FLOAT_HIDDEN.some(
    (r) => pathname === r || pathname.startsWith(`${r}/`),
  );
  const head = "font-display text-sm font-bold tracking-tight text-cream";
  const list = "mt-2 space-y-0.5 text-sm text-muted";
  const link =
    "inline-flex min-h-11 items-center transition-colors duration-150 hover:text-accent";
  const badge =
    "inline-flex items-center gap-1 rounded-full border border-line bg-raised px-2.5 py-1 text-[11px] font-bold text-muted";

  return (
    <footer className="pro-footer mt-16 w-full max-w-full min-w-0 border-t border-line chrome-surface text-cream">
      <div className="mx-auto grid w-full min-w-0 max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 lg:grid-cols-5">
        <div className="min-w-0">
          <p aria-label={SITE_NAME} className="flex min-w-0 items-center">
            <LogoLockup className="h-9 w-auto" />
          </p>
          <p className="mt-3.5 max-w-xs text-sm leading-relaxed text-muted">
            A shelf for AI, editing, design and streaming accounts, plus data and airtime. Pay
            in naira; your login is delivered automatically and kept in your
            account.
          </p>
          <p className="mt-4 flex flex-wrap gap-2">
            <span className={badge}>
              <BoltIcon className="h-3 w-3 text-accent" /> Automatic
              delivery
            </span>
            <span className={badge}>
              <ShieldIcon className="h-3 w-3 text-accent" /> Warranty
              included
            </span>
          </p>
        </div>

        <nav aria-label="Shop" className="min-w-0">
          <p className={head}>Shop</p>
          <ul className={list}>
            <li>
              <Link href={shopHref("/shop")} className={link}>
                All products
              </Link>
            </li>
            <li>
              <Link href={shopHref("/shop?category=AI%20Tools")} className={link}>
                AI Tools
              </Link>
            </li>
            <li>
              <Link href={shopHref("/shop?category=Editing")} className={link}>
                Editing
              </Link>
            </li>
            <li>
              <Link href={shopHref("/shop?category=Design")} className={link}>
                Design
              </Link>
            </li>
            <li>
              <Link href={shopHref("/shop?category=Streaming")} className={link}>
                Streaming
              </Link>
            </li>
            <li>
              <Link href={shopHref("/services")} className={link}>
                Data &amp; airtime
              </Link>
            </li>
          </ul>
        </nav>

        <nav aria-label="Your account" className="min-w-0">
          <p className={head}>{guestLanding ? "Get started" : "Your account"}</p>
          <ul className={list}>
            {!guestLanding && (
              <>
            <li>
              <Link href={shopHref("/account/purchases")} className={link}>
                My purchases
              </Link>
            </li>
            <li>
              <Link href={shopHref("/account/wallet")} className={link}>
                My wallet
              </Link>
            </li>
            <li>
              <Link href="/cart" className={link}>
                My bag
              </Link>
            </li>
              </>
            )}
            <li>
              <Link href="/track" className={link}>
                Track an order
              </Link>
            </li>
            {email ? (
              <li>
                <Link href="/account/support" className={link}>
                  My support
                </Link>
              </li>
            ) : (
              <>
                <li>
                  <Link href="/login" className={link}>
                    Log in
                  </Link>
                </li>
                <li>
                  <Link href="/signup" className={link}>
                    Register free
                  </Link>
                </li>
              </>
            )}
          </ul>
        </nav>

        <nav aria-label="Company" className="min-w-0">
          <p className={head}>Company</p>
          <ul className={list}>
            <li>
              <Link href="/#how-it-works" className={link}>
                How it works
              </Link>
            </li>
            <li>
              <Link href="/#faq" className={link}>
                Questions &amp; answers
              </Link>
            </li>
            <li>
              <Link href="/about" className={link}>
                About us
              </Link>
            </li>
            <li>
              <Link href="/contact" className={link}>
                Contact
              </Link>
            </li>
            <li>
              <Link href="/privacy" className={link}>
                Privacy policy
              </Link>
            </li>
            <li>
              <Link href="/terms" className={link}>
                Terms of service
              </Link>
            </li>
            <li>
              <Link href="/refund-policy" className={link}>
                Refund &amp; warranty
              </Link>
            </li>
          </ul>
        </nav>

        <div className="min-w-0">
          <p className={head}>Support</p>
          <ul className={list}>
            <li>
              <Link href="/contact" className={link}>
                Raise a support ticket
              </Link>
            </li>
            <li>
              <a
                className={link}
                target="_blank"
                rel="noreferrer"
                href={whatsappLink("Hi Digit Socialz! I need support.")}
              >
                WhatsApp: {WHATSAPP_DISPLAY}
              </a>
            </li>
            <li className="flex min-h-11 items-center">Delivery by email + order page</li>
            <li className="flex min-h-11 items-center">Replacement warranty included</li>
            <li className="flex min-h-11 items-center">Secure payment via Paystack</li>
          </ul>
        </div>
      </div>

      {/* Large logo along the bottom, above the copyright line and
          clear of the fixed mobile tab bar. */}
      <div className="border-t border-line">
        <div className={`mx-auto w-full min-w-0 max-w-7xl px-4 pt-8 sm:px-6 ${guestLanding ? "pb-8" : "pb-24 md:pb-8"}`}>
          <p
            aria-label={SITE_NAME}
            className="flex min-w-0 items-center gap-3 sm:gap-5"
          >
            <LogoLockup className="h-14 w-auto shrink-0 sm:h-24" />
          </p>
          <p className="mt-6 text-xs leading-relaxed text-faint">
            © {new Date().getFullYear()} {SITE_NAME}. All product names and
            brands belong to their respective owners.
          </p>
        </div>
      </div>

      {!hideFloat && !guestLanding && <SupportLauncher />}
    </footer>
  );
}
