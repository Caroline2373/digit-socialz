import type { Metadata, Viewport } from "next";
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { CartProvider } from "@/components/CartProvider";
import { SITE_NAME } from "@/lib/data";

export const metadata: Metadata = {
  title: {
    default: `${SITE_NAME} — Premium Accounts at Nigerian Prices`,
    template: `%s · ${SITE_NAME}`,
  },
  description:
    "Buy AI tools, CapCut Pro, design and streaming accounts at Nigerian prices. Delivered to your email and order page instantly after secure Paystack payment, with replacement warranty.",
};

export const viewport: Viewport = { themeColor: "#065f46" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col">
        <CartProvider>
          <Header />
          <main className="mx-auto w-full max-w-6xl flex-1 px-4">{children}</main>
          <Footer />
        </CartProvider>
      </body>
    </html>
  );
}
