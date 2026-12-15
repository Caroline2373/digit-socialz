import Link from "next/link";
import { SITE_NAME, WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";
import { BoltIcon, ChatIcon, ShieldIcon } from "./icons";

export default function Footer() {
  const head = "text-sm font-extrabold tracking-tight text-white";
  const list = "mt-3.5 space-y-2.5 text-sm text-zinc-400";
  const link = " hover:text-flame-300";
  return (
    <footer className="mt-16 border-t border-[#221d17] bg-coal">
      <div className="mx-auto grid max-w-7xl gap-10 px-3.5 py-12 sm:px-6 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <p className="flex items-center gap-2">
            <span className="relative grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-flame-400 to-flame-700 text-[15px] font-black text-white shadow-flame">
              D
            </span>
            <span className="text-[17px] font-extrabold tracking-tight text-white">
              Digit<span className="text-flame-400">Socialz</span>
            </span>
          </p>
          <p className="mt-3.5 max-w-xs text-sm leading-relaxed text-zinc-400">
            A Nigerian shelf for AI, editing, design and streaming accounts. Pay
            in naira; your login is delivered automatically and kept in your
            account.
          </p>
          <p className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold">
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#29160b] px-2.5 py-1 text-flame-300 border border-[#5a2d14]">
              <BoltIcon className="h-3 w-3" /> Automatic delivery
            </span>
            <span className="inline-flex items-center gap-1 rounded-lg bg-[#16130f] px-2.5 py-1 text-zinc-300 border border-[#332a21]">
              <ShieldIcon className="h-3 w-3 text-flame-400" /> Warranty
              included
            </span>
          </p>
        </div>
        <div>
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
        </div>
        <div>
          <p className={head}>Your account</p>
          <ul className={list}>
            <li>
              <Link href="/account" className={link}>
                My purchases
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
            <li>
              <Link href="/cart" className={link}>
                My bag
              </Link>
            </li>
          </ul>
        </div>
        <div>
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
        </div>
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
      <div className="border-t border-[#221d17] pb-20 md:pb-0">
        <p className="mx-auto max-w-7xl px-3.5 py-4 text-xs text-zinc-400 sm:px-6">
          © {new Date().getFullYear()} {SITE_NAME}. All product names and brands
          belong to their respective owners.
        </p>
      </div>
      <a
        href={whatsappLink("Hi! I want to buy an account.")}
        target="_blank"
        rel="noreferrer"
        aria-label={`Chat with ${SITE_NAME} support on WhatsApp (${WHATSAPP_DISPLAY})`}
        className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-40 grid h-12 w-12 animate-pop place-items-center rounded-full bg-gradient-to-br from-[#2fe673] to-[#1da851] text-white shadow-pop transition-transform duration-150 active:scale-90 md:bottom-6 md:right-6"
      >
        <ChatIcon className="h-6 w-6" />
      </a>
    </footer>
  );
}
