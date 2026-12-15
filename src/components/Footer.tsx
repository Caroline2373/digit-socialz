import Link from "next/link";
import { SITE_NAME, WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";
import { BoltIcon, ChatIcon, ShieldIcon } from "./icons";

export default function Footer() {
  const head = "text-sm font-extrabold tracking-tight text-white";
  const list = "mt-3.5 space-y-2.5 text-sm text-zinc-400";
  const link = "transition duration-300 hover:text-flame-300";
  return (
    <footer className="mt-16 border-t border-white/[.06] bg-coal/60">
      <div className="mx-auto grid max-w-7xl gap-10 px-3.5 py-12 sm:px-6 sm:grid-cols-2 lg:grid-cols-5">
        <div>
          <p className="flex items-center gap-2">
            <span className="relative grid h-9 w-9 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-flame-600 via-flame-500 to-amber-400 text-[15px] font-black text-white shadow-glow">
              D
              <span className="pointer-events-none absolute -right-2 -top-3 h-6 w-6 rounded-full bg-white/30 blur-md" />
            </span>
            <span className="text-[17px] font-extrabold tracking-tight text-white">
              Digit<span className="bg-gradient-to-r from-flame-400 to-amber-400 bg-clip-text text-transparent">Socialz</span>
            </span>
          </p>
          <p className="mt-3.5 max-w-xs text-sm leading-relaxed text-zinc-400">
            Premium AI tools, editing and streaming accounts at Nigerian prices — delivered to your email and order page, automatically.
          </p>
          <p className="mt-4 flex flex-wrap gap-2 text-[11px] font-bold">
            <span className="inline-flex items-center gap-1 rounded-full bg-flame-500/12 px-2.5 py-1 text-flame-300 ring-1 ring-inset ring-flame-500/25">
              <BoltIcon className="h-3 w-3" /> Instant delivery
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-white/[.05] px-2.5 py-1 text-zinc-300 ring-1 ring-inset ring-white/10">
              <ShieldIcon className="h-3 w-3 text-flame-400" /> Warranty included
            </span>
          </p>
        </div>
        <div>
          <p className={head}>Shop</p>
          <ul className={list}>
            <li><Link href="/shop" className={link}>All products</Link></li>
            <li><Link href="/shop?cat=AI%20Tools" className={link}>AI Tools</Link></li>
            <li><Link href="/shop?cat=Editing" className={link}>Editing</Link></li>
            <li><Link href="/shop?cat=Design" className={link}>Design</Link></li>
            <li><Link href="/shop?cat=Streaming" className={link}>Streaming</Link></li>
          </ul>
        </div>
        <div>
          <p className={head}>Your account</p>
          <ul className={list}>
            <li><Link href="/account" className={link}>My purchases</Link></li>
            <li><Link href="/track" className={link}>Track an order</Link></li>
            <li><Link href="/login" className={link}>Log in</Link></li>
            <li><Link href="/signup" className={link}>Register free</Link></li>
            <li><Link href="/cart" className={link}>My bag</Link></li>
          </ul>
        </div>
        <div>
          <p className={head}>Company</p>
          <ul className={list}>
            <li><Link href="/about" className={link}>About us</Link></li>
            <li><Link href="/contact" className={link}>Contact</Link></li>
            <li><Link href="/privacy" className={link}>Privacy policy</Link></li>
            <li><Link href="/terms" className={link}>Terms of service</Link></li>
            <li><Link href="/refund-policy" className={link}>Refund &amp; warranty</Link></li>
          </ul>
        </div>
        <div>
          <p className={head}>Support</p>
          <ul className={list}>
            <li>
              <a className={link} target="_blank" rel="noreferrer"
                 href={whatsappLink("Hi Digit Socialz! I need support.")}>
                WhatsApp: {WHATSAPP_DISPLAY}
              </a>
            </li>
            <li>Delivery by email + order page</li>
            <li>Replacement warranty included</li>
            <li>Secure payment via Paystack</li>
          </ul>
        </div>
      </div>
      <div className="overflow-hidden px-3.5 sm:px-6" aria-hidden>
        <p className="mx-auto max-w-7xl select-none whitespace-nowrap text-center text-[13.5vw] font-black leading-[.85] tracking-tight text-white/[.05] lg:text-[11rem]">
          Digit<span className="bg-gradient-to-r from-flame-500/25 to-amber-400/25 bg-clip-text text-transparent">Socialz</span>
        </p>
      </div>
      <div className="border-t border-white/[.06] pb-20 md:pb-0">
        <p className="mx-auto max-w-7xl px-3.5 py-4 text-xs text-zinc-400 sm:px-6">
          © {new Date().getFullYear()} {SITE_NAME}. All product names and brands belong to their respective owners.
        </p>
      </div>
      <a href={whatsappLink("Hi! I want to buy an account.")} target="_blank" rel="noreferrer"
         aria-label={`Chat with ${SITE_NAME} support on WhatsApp (${WHATSAPP_DISPLAY})`}
         className="fixed bottom-[calc(5.75rem+env(safe-area-inset-bottom))] right-4 z-40 grid h-12 w-12 place-items-center rounded-full bg-[#25D366] text-white shadow-lift transition duration-300 hover:scale-105 active:scale-95 md:bottom-6 md:right-6">
        <ChatIcon className="h-6 w-6" />
      </a>
    </footer>
  );
}
