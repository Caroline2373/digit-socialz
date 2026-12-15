import Link from "next/link";
import { SITE_NAME, WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";
import { BoltIcon, ChatIcon, ShieldIcon } from "./icons";
import LogoMark from "./LogoMark";

/**
 * Always-dark footer in both themes: fixed near-black panel, cream
 * text and warm muted links, so it anchors the page whether the
 * visitor is in the dark theme or the cream light theme. Link
 * columns first, then the large Digit Socialz logo along the
 * bottom, clear of the mobile tab bar.
 */
export default function Footer() {
  const head = "font-display text-sm font-bold tracking-tight text-[#f7f2ee]";
  const list = "mt-3.5 space-y-2.5 text-sm text-[#b8aba3]";
  const link = "transition-colors duration-150 hover:text-[#fdba74]";
  const badge =
    "inline-flex items-center gap-1 rounded-full border border-[#3d332e] bg-[#1e1917] px-2.5 py-1 text-[11px] font-bold text-[#b8aba3]";

  return (
    <footer className="mt-16 border-t border-[#2a2320] bg-[#120e0c] text-[#f7f2ee]">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <p className="flex items-center gap-2">
            <LogoMark />
            <span className="font-display text-[17px] font-bold tracking-tight">
              Digit<span className="text-[#fb923c]">Socialz</span>
            </span>
          </p>
          <p className="mt-3.5 max-w-xs text-sm leading-relaxed text-[#b8aba3]">
            A shelf for AI, editing, design and streaming accounts. Pay
            in naira; your login is delivered automatically and kept in your
            account.
          </p>
          <p className="mt-4 flex flex-wrap gap-2">
            <span className={badge}>
              <BoltIcon className="h-3 w-3 text-[#fb923c]" /> Automatic
              delivery
            </span>
            <span className={badge}>
              <ShieldIcon className="h-3 w-3 text-[#fb923c]" /> Warranty
              included
            </span>
          </p>
        </div>

        <nav aria-label="Shop">
          <p className={head}>Shop</p>
          <ul className={list}>
            <li>
              <Link href="/shop" className={link}>
                All products
              </Link>
            </li>
            <li>
              <Link href="/shop?cat=AI%20Tools" className={link}>
                AI Tools
              </Link>
            </li>
            <li>
              <Link href="/shop?cat=Editing" className={link}>
                Editing
              </Link>
            </li>
            <li>
              <Link href="/shop?cat=Design" className={link}>
                Design
              </Link>
            </li>
            <li>
              <Link href="/shop?cat=Streaming" className={link}>
                Streaming
              </Link>
            </li>
          </ul>
        </nav>

        <nav aria-label="Your account">
          <p className={head}>Your account</p>
          <ul className={list}>
            <li>
              <Link href="/account" className={link}>
                My purchases
              </Link>
            </li>
            <li>
              <Link href="/account/wallet" className={link}>
                My wallet
              </Link>
            </li>
            <li>
              <Link href="/cart" className={link}>
                My bag
              </Link>
            </li>
            <li>
              <Link href="/track" className={link}>
                Track an order
              </Link>
            </li>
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
          </ul>
        </nav>

        <nav aria-label="Company">
          <p className={head}>Company</p>
          <ul className={list}>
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

        <div>
          <p className={head}>Support</p>
          <ul className={list}>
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
            <li>Delivery by email + order page</li>
            <li>Replacement warranty included</li>
            <li>Secure payment via Paystack</li>
          </ul>
        </div>
      </div>

      {/* Large logo along the bottom, above the copyright line and
          clear of the fixed mobile tab bar. */}
      <div className="border-t border-[#2a2320]">
        <div className="mx-auto max-w-7xl px-4 pb-24 pt-8 sm:px-6 md:pb-8">
          <p
            aria-label={SITE_NAME}
            className="flex items-center gap-3 sm:gap-5"
          >
            <LogoMark className="h-12 w-12 text-xl sm:h-16 sm:w-16 sm:text-3xl" />
            <span
              aria-hidden="true"
              className="font-display text-[clamp(2.35rem,9.5vw,6.25rem)] font-extrabold leading-none tracking-tight"
            >
              Digit<span className="text-[#fb923c]">Socialz</span>
            </span>
          </p>
          <p className="mt-6 text-xs leading-relaxed text-[#9d8e85]">
            © {new Date().getFullYear()} {SITE_NAME}. All product names and
            brands belong to their respective owners.
          </p>
        </div>
      </div>

      <a
        href={whatsappLink("Hi! I want to buy an account.")}
        target="_blank"
        rel="noreferrer"
        aria-label={`Chat with ${SITE_NAME} support on WhatsApp (${WHATSAPP_DISPLAY})`}
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-40 grid h-12 w-12 place-items-center rounded-full border border-[#3d332e] bg-[#1e1917] text-[#f7f2ee] transition-colors duration-150 hover:border-[#fb923c]/70 active:scale-95 md:bottom-6 md:right-6"
      >
        <ChatIcon className="h-6 w-6" />
      </a>
    </footer>
  );
}
