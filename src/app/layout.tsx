import type { Metadata, Viewport } from "next";
import { DM_Sans, Space_Grotesk } from "next/font/google";

// Originality redesign font pairing: Space Grotesk for display
// headings, DM Sans for body/UI (replaces the previous Inter-only set).
const display = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
  variable: "--font-display",
});
const body = DM_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "700", "900"],
  display: "swap",
  variable: "--font-body",
});
import "./globals.css";
import SiteChrome from "@/components/SiteChrome";
import { CartProvider } from "@/components/CartProvider";
import { SITE_NAME } from "@/lib/data";
import { SITE_URL } from "@/lib/site";

const TITLE = `${SITE_NAME} — AI, Editing & Streaming Accounts in Naira`;
const DESCRIPTION =
  "Digit Socialz sells AI tool, CapCut Pro, design and streaming accounts in Nigeria, priced in naira. Pay with Paystack and your login is delivered automatically to your email and order page, with replacement warranty.";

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
  // color-scheme meta + theme-color: stop Chrome Android force-dark /
  // auto-darkening mis-rendering the already-dark site (round 3).
  colorScheme: "dark",
  themeColor: "#080706",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-GB" className={`${display.variable} ${body.variable}`}>
      <body className="flex min-h-dvh flex-col">
        {/* Low-end detection before first paint: globals.css turns
 every animation/transition off under [data-low-end]. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if((navigator.hardwareConcurrency||8)<=4||(navigator.deviceMemory||8)<=4)document.documentElement.dataset.lowEnd='1'}catch(e){}",
          }}
        />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-flame-500 focus:px-5 focus:py-2.5 focus:text-sm focus:font-extrabold focus:text-white focus: focus:outline-none"
        >
          Skip to content
        </a>
        <CartProvider>
          <SiteChrome>{children}</SiteChrome>
        </CartProvider>
      </body>
    </html>
  );
}
