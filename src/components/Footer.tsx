import Link from "next/link";
import { SITE_NAME, WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";
import { ChatIcon } from "./icons";

export default function Footer() {
  const col = "text-sm";
  const head = "text-sm font-semibold text-zinc-900";
  const list = "mt-3 space-y-2 text-zinc-500";
  const link = "transition hover:text-zinc-950";
  return (
    <footer className="mt-20 border-t border-zinc-200 bg-white">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="flex items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-zinc-950 text-[13px] font-bold text-white">D</span>
            <span className="text-[17px] font-bold tracking-tight text-zinc-950">{SITE_NAME}</span>
          </p>
          <p className="mt-3 max-w-xs text-sm leading-relaxed text-zinc-500">
            Premium AI tools, editing and streaming accounts at Nigerian prices — delivered to your email and order page, automatically.
          </p>
        </div>
        <div className={col}>
          <p className={head}>Shop</p>
          <ul className={list}>
            <li><Link href="/shop" className={link}>All products</Link></li>
            <li><Link href="/shop?cat=AI%20Tools" className={link}>AI Tools</Link></li>
            <li><Link href="/shop?cat=Editing" className={link}>Editing</Link></li>
            <li><Link href="/shop?cat=Streaming" className={link}>Streaming</Link></li>
          </ul>
        </div>
        <div className={col}>
          <p className={head}>Your orders</p>
          <ul className={list}>
            <li><Link href="/account" className={link}>My account &amp; order history</Link></li>
            <li><Link href="/track" className={link}>Track an order</Link></li>
            <li><Link href="/login" className={link}>Log in</Link></li>
            <li><Link href="/signup" className={link}>Create account</Link></li>
          </ul>
        </div>
        <div className={col}>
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
      <div className="border-t border-zinc-100">
        <p className="mx-auto max-w-6xl px-4 py-4 text-xs text-zinc-400">
          © {new Date().getFullYear()} {SITE_NAME}. All product names and brands belong to their respective owners.
        </p>
      </div>
      <a href={whatsappLink("Hi! I want to buy an account.")} target="_blank" rel="noreferrer"
         aria-label={`Chat with ${SITE_NAME} support on WhatsApp (${WHATSAPP_DISPLAY})`}
         className="fixed bottom-5 right-5 z-40 grid h-12 w-12 place-items-center rounded-full bg-[#25D366] text-white shadow-lg shadow-zinc-950/20 transition hover:scale-105">
        <ChatIcon className="h-6 w-6" />
      </a>
    </footer>
  );
}
