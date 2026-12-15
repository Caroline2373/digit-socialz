import type { Metadata, Viewport } from "next";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { CartProvider } from "@/components/CartProvider";
import { SITE_NAME } from "@/lib/data";

export const metadata: Metadata = {
  title: {
    default: `${SITE_NAME} — Premium Accounts, Instant Delivery`,
    template: `%s · ${SITE_NAME}`,
  },
  description:
    "AI tools, CapCut Pro, design and streaming accounts at Nigerian prices. Sign in, pay securely with Paystack, and get instant delivery to your email and order page — with replacement warranty.",
};

export const viewport: Viewport = { themeColor: "#080706" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body className="flex min-h-screen flex-col">
        <CartProvider>
          <Header />
          <main className="mx-auto w-full max-w-7xl flex-1 px-3.5 pb-24 sm:px-6 md:pb-10">
            {children}
          </main>
          <Footer />
        </CartProvider>
      </body>
    </html>
  );
}
