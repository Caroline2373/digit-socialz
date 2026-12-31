import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";

// Premium fintech pairing: Plus Jakarta Sans headings, Inter
// body/UI. Variable fonts (no weight list) = one file per family
// covering every weight the design uses, instead of four static
// files each. Batch 4: both preloaded (headings are above the
// fold on every page; display:swap still covers slow loads, and
// the hashed files are cached immutable after first visit).
const display = Plus_Jakarta_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-display",
});
const body = display;
import "./globals.css";
import { cookies } from "next/headers";
import SiteChrome from "@/components/SiteChrome";
import ShineSync from "@/components/ShineSync";
import HeaderBootstrap from "@/components/HeaderBootstrap";
import { CartProvider } from "@/components/CartProvider";
import { ToastProvider } from "@/components/Toast";
import { SITE_NAME } from "@/lib/data";
import { SITE_URL } from "@/lib/site";
import { getSections } from "@/lib/sections";

const TITLE = `${SITE_NAME} — AI, Editing & Streaming Accounts in Naira`;
const DESCRIPTION =
  "Digit Socialz sells AI tool, CapCut Pro, design and streaming accounts priced in naira, plus data and airtime from your wallet. Pay with Paystack and your login is delivered automatically to your email and order page, with replacement warranty.";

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
    "premium accounts in naira",
    "buy CapCut Pro in naira",
    "AI tools accounts",
    "ChatGPT Plus in naira",
    "Canva Pro in naira",
    "streaming accounts in naira",
    "automated delivery accounts",
    "digital products in naira",
    "buy data in naira",
    "buy airtime in naira",
  ],
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon-512.png", type: "image/png", sizes: "512x512" },
      { url: "/icon-192.png", type: "image/png", sizes: "192x192" },
    ],
    apple: [{ url: "/apple-touch-icon.png", type: "image/png", sizes: "180x180" }],
    shortcut: ["/favicon.ico"],
  },
  manifest: "/manifest.webmanifest",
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
  // Search-engine ownership verification (optional; DNS TXT in
  // Cloudflare is preferred and needs no code). Set
  // GOOGLE_SITE_VERIFICATION / BING_SITE_VERIFICATION in host env
  // to the token only, then redeploy.
  verification: {
    ...(process.env.GOOGLE_SITE_VERIFICATION
      ? { google: process.env.GOOGLE_SITE_VERIFICATION }
      : {}),
    ...(process.env.BING_SITE_VERIFICATION
      ? { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION } }
      : {}),
  },
};

export const viewport: Viewport = {
  // color-scheme meta + theme-color: stop Chrome Android force-dark /
  // auto-darkening mis-rendering the already-dark site (round 3).
  colorScheme: "light",
  themeColor: "#FFFFFF",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // UI hint only (ds_user is the non-httpOnly email cookie):
  // presence means "probably signed in" so SSR keeps app chrome;
  // absence renders the guest portfolio landing with no bottom
  // nav/search/bag in the HTML. Never used for authorisation.
  const authHint = Boolean((await cookies()).get("ds_user")?.value);
  const sections = await getSections().catch(() => undefined);
  return (
    <html lang="en-GB" data-theme="light" suppressHydrationWarning className={`${display.variable} ${body.variable}`}>
      <body className="flex min-h-dvh w-full max-w-full flex-col text-cream">
        <script dangerouslySetInnerHTML={{ __html: "try{localStorage.removeItem('ds-theme-pref');localStorage.removeItem('ds-theme');document.documentElement.dataset.theme='light'}catch(e){}try{if((navigator.hardwareConcurrency||8)<=4||(navigator.deviceMemory||8)<=4)document.documentElement.dataset.lowEnd='1'}catch(e){}" }} />
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-accent focus:px-5 focus:py-3 focus:text-sm focus:font-bold focus:text-on-accent focus:outline-none"
        >
          Skip to content
        </a>
        <ShineSync />
        <ToastProvider>
          <CartProvider>
            <HeaderBootstrap authHint={authHint} initialSections={sections}>
              <SiteChrome>{children}</SiteChrome>
            </HeaderBootstrap>
          </CartProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
