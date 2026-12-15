import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";

const inter = Inter({ subsets: ["latin"], weight: ["400","500","600","700","800","900"], display: "swap", variable: "--font-inter" });
import "./globals.css";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { CartProvider } from "@/components/CartProvider";
import { SITE_NAME } from "@/lib/data";
import { SITE_URL } from "@/lib/site";

const TITLE = `${SITE_NAME} — Premium Accounts, Instant Delivery`;
const DESCRIPTION =
  "AI tools, CapCut Pro, design and streaming accounts at Nigerian prices. Sign in, pay securely with Paystack, and get instant delivery to your email and order page — with replacement warranty.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: TITLE,
    template: `%s · ${SITE_NAME}`,
  },
  description: DESCRIPTION,
  applicationName: SITE_NAME,
  authors: [{ name: SITE_NAME, url: SITE_URL }],
  creator: SITE_NAME,
  publisher: SITE_NAME,
  category: "shopping",
  keywords: [
    "Digit Socialz",
    "premium accounts Nigeria",
    "buy CapCut Pro Nigeria",
    "AI tools accounts",
    "ChatGPT Plus Nigeria",
    "Canva Pro Nigeria",
    "streaming accounts Nigeria",
    "instant delivery accounts",
    "digital products Nigeria",
  ],
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_GB",
    url: "/",
    siteName: SITE_NAME,
    title: TITLE,
    description: DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: TITLE,
    description: DESCRIPTION,
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#080706",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB" className={inter.variable}>
      <body className="flex min-h-screen flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-flame-500 focus:px-5 focus:py-2.5 focus:text-sm focus:font-extrabold focus:text-white focus:shadow-glow focus:outline-none focus:ring-4 focus:ring-flame-500/40"
        >
          Skip to content
        </a>
        <CartProvider>
          <Header />
          <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-3.5 pb-24 sm:px-6 md:pb-10">
            {children}
          </main>
          <Footer />
        </CartProvider>
      </body>
    </html>
  );
}
