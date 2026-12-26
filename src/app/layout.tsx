import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";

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
const body = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-body",
});
import "./globals.css";
import { cookies, headers } from "next/headers";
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
  colorScheme: "dark light",
  themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#0B0A09" }, { media: "(prefers-color-scheme: light)", color: "#F6F1EA" }],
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
  const standaloneStorefront = (await headers()).get("x-seller-storefront") === "1";
  const sections = await getSections().catch(() => undefined);
  return (
    <html lang="en-GB" data-theme="dark" suppressHydrationWarning className={`${display.variable} ${body.variable}`}>
      <body className="flex min-h-dvh w-full max-w-full flex-col text-cream">
        {/* Pre-paint theme + low-end detection: reads ds-theme-pref
 (light|dark|system, migrating legacy ds-theme), resolves system via
 matchMedia, sets data-theme + data-theme-pref so there is no flash
 or half/half theme. globals.css turns animation off under
 [data-low-end]. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var p=localStorage.getItem('ds-theme-pref');if(p!=='light'&&p!=='dark'&&p!=='system'){var l=localStorage.getItem('ds-theme');p=(l==='light'||l==='dark')?l:'system';localStorage.setItem('ds-theme-pref',p)}var t=p==='system'?(matchMedia('(prefers-color-scheme: light)').matches?'light':'dark'):p;var d=document.documentElement;d.dataset.theme=t;d.style.setProperty('--shine-delay',(-(Date.now()%3000)/1000)+'s');d.dataset.themePref=p;localStorage.setItem('ds-theme',t);var c=t==='light'?'#F6F1EA':'#0B0A09';document.querySelectorAll('meta[name=theme-color]').forEach(function(m){m.content=c})}catch(e){}try{if((navigator.hardwareConcurrency||8)<=4||(navigator.deviceMemory||8)<=4)document.documentElement.dataset.lowEnd='1'}catch(e){}",
          }}
        />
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
              <SiteChrome standaloneStorefront={standaloneStorefront}>{children}</SiteChrome>
            </HeaderBootstrap>
          </CartProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
