import type { Metadata } from "next";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { CartProvider } from "@/components/CartProvider";
import { SITE_NAME } from "@/lib/data";

export const metadata: Metadata = {
  title: `${SITE_NAME} — AI Tools, CapCut Pro & Premium Accounts in Nigeria`,
  description: "Digit Socialz: buy ChatGPT Plus, CapCut Pro, Canva Pro, Netflix and more at Nigerian prices. Delivered to your email instantly after payment, replacement warranty, secure Paystack payment.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <CartProvider>
          <Header />
          <main className="mx-auto max-w-6xl px-4">{children}</main>
          <Footer />
        </CartProvider>
      </body>
    </html>
  );
}
