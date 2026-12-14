import Link from "next/link";
import { SITE_NAME, WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";

export default function Footer() {
  return (
    <footer className="mt-20 border-t border-white/10">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-3">
        <div>
          <p className="text-lg font-extrabold">⚡ {SITE_NAME}</p>
          <p className="mt-2 text-sm text-white/60">Premium AI tools, editing & streaming accounts at Nigerian prices — delivered to your email instantly, 24/7.</p>
        </div>
        <div className="text-sm">
          <p className="font-bold">Shop</p>
          <ul className="mt-3 space-y-2 text-white/60">
            <li><Link href="/shop" className="hover:text-white">All products</Link></li>
            <li><Link href="/shop?cat=AI%20Tools" className="hover:text-white">AI Tools</Link></li>
            <li><Link href="/shop?cat=Editing" className="hover:text-white">Editing</Link></li>
            <li><Link href="/track" className="hover:text-white">Track your order</Link></li>
          </ul>
        </div>
        <div className="text-sm">
          <p className="font-bold">Support</p>
          <ul className="mt-3 space-y-2 text-white/60">
            <li><a className="hover:text-white" target="_blank" href={whatsappLink("Hi Digit Socialz! I need support.")}>WhatsApp support: {WHATSAPP_DISPLAY}</a></li>
            <li>Delivery: to your email + order page</li>
            <li>Replacement warranty on every product</li>
            <li>Secure payment via Paystack</li>
          </ul>
        </div>
      </div>
      <p className="border-t border-white/10 py-4 text-center text-xs text-white/40">
        © {new Date().getFullYear()} {SITE_NAME}. All product names belong to their respective owners.
      </p>
      <a href={whatsappLink("Hi! I want to buy an account.")} target="_blank" aria-label={`Chat with Digit Socialz support on WhatsApp (${WHATSAPP_DISPLAY})`}
         className="fixed bottom-5 right-5 z-40 grid h-14 w-14 place-items-center rounded-full bg-[#25D366] text-2xl shadow-xl shadow-black/50 transition hover:scale-105">💬</a>
    </footer>
  );
}
