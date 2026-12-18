import type { Product } from "./types";

/**
 * ============================================================
 *  Digit Socialz — seed catalog + site config
 * ============================================================
 * Products and prices are managed by the ADMIN in /ds-control
 * (create / edit / deactivate products, change prices anytime).
 * The products below are only the initial seed examples: loaded
 * on first boot in demo mode (with fake demo stock), and seeded
 * once into Supabase on first production request (products only,
 * NO stock) where admin edits/deletes then persist permanently.
 * Seed prices are PLACEHOLDERS in naira (₦).
 */

export const SITE_NAME = process.env.NEXT_PUBLIC_SITE_NAME || "Digit Socialz";
// Support WhatsApp: 09017020999 -> international 2349017020999
const rawWhatsapp = (process.env.NEXT_PUBLIC_WHATSAPP_NUMBER || "2349017020999").replace(/\D/g, "");
// Normalise local format (09017020999) to international (2349017020999)
// so display and wa.me links are correct whatever the env var holds.
export const WHATSAPP_NUMBER =
  rawWhatsapp.startsWith("0") && rawWhatsapp.length === 11
    ? `234${rawWhatsapp.slice(1)}`
    : rawWhatsapp;
export const WHATSAPP_DISPLAY =
  WHATSAPP_NUMBER.startsWith("234") && WHATSAPP_NUMBER.length === 13
    ? `0${WHATSAPP_NUMBER.slice(3, 6)} ${WHATSAPP_NUMBER.slice(6, 9)} ${WHATSAPP_NUMBER.slice(9)}`
    : `+${WHATSAPP_NUMBER}`;
export const whatsappLink = (msg: string) =>
  `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;

// Suggested categories for the admin form; admin can type any new one.
export const CATEGORIES = ["AI Tools", "Editing", "Design", "Streaming"] as const;

export const SEED_PRODUCTS: Product[] = [
  {
    slug: "capcut-pro",
    name: "CapCut Pro",
    category: "Editing",
    tagline: "Unlock every premium effect, transition & export in 4K with no watermark.",
    description: "Full CapCut Pro access for your phone and PC. Premium effects, AI tools, cloud storage and watermark-free exports — activated on your account, delivered automatically after payment.",
    features: ["All premium effects & transitions", "No watermark, 4K export", "AI background removal & auto captions", "Works on phone + PC", "Replacement warranty included"], badge: "Best Seller",
    rating: 4.9, sales: 2314, warrantyDays: 30,
    deliveryNote: "Delivered to your email instantly after payment.",
    active: true, featured: true,
    variants: [
      { id: "capcut-pro-1m", label: "1 Month", durationDays: 30, priceNgn: 3500, compareAtNgn: 6000, demoStock: 6, active: true },
      { id: "capcut-pro-3m", label: "3 Months", durationDays: 90, priceNgn: 8500, compareAtNgn: 15000, demoStock: 4, active: true },
      { id: "capcut-pro-12m", label: "1 Year", durationDays: 365, priceNgn: 25000, compareAtNgn: 45000, demoStock: 3, active: true },
    ],
  },
  {
    slug: "chatgpt-plus",
    name: "ChatGPT Plus",
    category: "AI Tools",
    tagline: "GPT-5 access, faster replies, image generation and advanced data analysis.",
    description: "ChatGPT Plus subscription access with the latest models, priority speed, DALL·E image generation, file uploads and custom GPTs.",
    features: ["Latest GPT models", "Image generation included", "Priority access at peak times", "File & data analysis", "Replacement warranty included"], badge: "Hot",
    rating: 4.8, sales: 1876, warrantyDays: 30,
    deliveryNote: "Delivered to your email instantly after payment.",
    active: true, featured: true,
    variants: [
      { id: "chatgpt-plus-1m", label: "1 Month", durationDays: 30, priceNgn: 12000, compareAtNgn: 20000, demoStock: 5, active: true },
      { id: "chatgpt-plus-3m", label: "3 Months", durationDays: 90, priceNgn: 32000, compareAtNgn: 55000, demoStock: 3, active: true },
    ],
  },
  {
    slug: "canva-pro",
    name: "Canva Pro",
    category: "Design",
    tagline: "Premium templates, background remover, brand kit — on your own email.",
    description: "Canva Pro activated on your personal email via team invite. Millions of premium templates, stock photos, Magic Studio AI tools and background remover.",
    features: ["Activated on your own email", "All premium templates & assets", "Background remover + Magic Studio", "Brand kit & 1TB storage", "Replacement warranty included"], badge: "Best Seller",
    rating: 4.9, sales: 3102, warrantyDays: 90,
    deliveryNote: "Delivered to your email instantly after payment.",
    active: true, featured: true,
    variants: [
      { id: "canva-pro-1m", label: "1 Month", durationDays: 30, priceNgn: 2000, compareAtNgn: 4500, demoStock: 8, active: true },
      { id: "canva-pro-12m", label: "1 Year", durationDays: 365, priceNgn: 12000, compareAtNgn: 30000, demoStock: 5, active: true },
      { id: "canva-pro-lifetime", label: "Lifetime*", durationDays: 1825, priceNgn: 20000, compareAtNgn: 50000, demoStock: 2, active: true },
    ],
  },
  {
    slug: "claude-pro",
    name: "Claude Pro",
    category: "AI Tools",
    tagline: "Higher limits, Claude's best models, Projects and priority access.",
    description: "Claude Pro access for serious writing, coding and research — much higher usage limits than the free plan, plus Projects and early feature access.",
    features: ["5x+ usage vs free plan", "Best Claude models", "Projects & file analysis", "Priority access", "Replacement warranty included"],
    rating: 4.8, sales: 964, warrantyDays: 30,
    deliveryNote: "Delivered to your email instantly after payment.",
    active: true, featured: false,
    variants: [
      { id: "claude-pro-1m", label: "1 Month", durationDays: 30, priceNgn: 13000, compareAtNgn: 21000, demoStock: 4, active: true },
      { id: "claude-pro-3m", label: "3 Months", durationDays: 90, priceNgn: 35000, compareAtNgn: 58000, demoStock: 2, active: true },
    ],
  },
  {
    slug: "gemini-advanced",
    name: "Gemini Advanced",
    category: "AI Tools",
    tagline: "Google's most capable AI + 2TB Google One storage bundled.",
    description: "Gemini Advanced with Google's top model in Gmail, Docs and Drive, plus 2TB of Google One storage on the account.",
    features: ["Top Gemini model", "AI inside Gmail & Docs", "2TB Google One storage", "Deep Research mode", "Replacement warranty included"],
    rating: 4.7, sales: 731, warrantyDays: 30,
    deliveryNote: "Delivered to your email instantly after payment.",
    active: true, featured: false,
    variants: [
      { id: "gemini-adv-1m", label: "1 Month", durationDays: 30, priceNgn: 8000, compareAtNgn: 14000, demoStock: 5, active: true },
      { id: "gemini-adv-12m", label: "1 Year", durationDays: 365, priceNgn: 45000, compareAtNgn: 90000, demoStock: 2, active: true },
    ],
  },
  {
    slug: "netflix-premium",
    name: "Netflix Premium",
    category: "Streaming",
    tagline: "4K Ultra HD streaming on TV, phone and laptop.",
    description: "Netflix Premium profile access in full 4K Ultra HD. Watch on any device with your own profile and PIN protection.",
    features: ["4K Ultra HD quality", "Your own profile + PIN", "TV, phone, laptop", "No interruptions", "Replacement warranty included"], badge: "Popular",
    rating: 4.7, sales: 4208, warrantyDays: 30,
    deliveryNote: "Delivered to your email instantly after payment.",
    active: true, featured: true,
    variants: [
      { id: "netflix-premium-1m", label: "1 Month", durationDays: 30, priceNgn: 4000, compareAtNgn: 7000, demoStock: 7, active: true },
      { id: "netflix-premium-3m", label: "3 Months", durationDays: 90, priceNgn: 10000, compareAtNgn: 18000, demoStock: 4, active: true },
    ],
  },
  {
    slug: "spotify-premium",
    name: "Spotify Premium",
    category: "Streaming",
    tagline: "Ad-free music, offline downloads, highest audio quality.",
    description: "Spotify Premium on your own account — no ads, unlimited skips, offline mode and very-high-quality audio on every device.",
    features: ["Activated on your account", "Zero ads, unlimited skips", "Offline downloads", "Highest audio quality", "Replacement warranty included"],
    rating: 4.8, sales: 2650, warrantyDays: 30,
    deliveryNote: "Delivered to your email instantly after payment.",
    active: true, featured: true,
    variants: [
      { id: "spotify-premium-1m", label: "1 Month", durationDays: 30, priceNgn: 2500, compareAtNgn: 4000, demoStock: 6, active: true },
      { id: "spotify-premium-12m", label: "1 Year", durationDays: 365, priceNgn: 18000, compareAtNgn: 35000, demoStock: 3, active: true },
    ],
  },
  {
    slug: "youtube-premium",
    name: "YouTube Premium",
    category: "Streaming",
    tagline: "No ads, background play, downloads + YouTube Music included.",
    description: "YouTube Premium activated for your Google account. Ad-free videos, background play, offline downloads and YouTube Music Premium bundled.",
    features: ["Zero ads on YouTube", "Background & offline play", "YouTube Music included", "Works on all devices", "Replacement warranty included"],
    rating: 4.8, sales: 1980, warrantyDays: 30,
    deliveryNote: "Delivered to your email instantly after payment.",
    active: true, featured: true,
    variants: [
      { id: "youtube-premium-1m", label: "1 Month", durationDays: 30, priceNgn: 3000, compareAtNgn: 5500, demoStock: 6, active: true },
      { id: "youtube-premium-12m", label: "1 Year", durationDays: 365, priceNgn: 22000, compareAtNgn: 40000, demoStock: 3, active: true },
    ],
  },
  {
    slug: "adobe-creative-cloud",
    name: "Adobe Creative Cloud",
    category: "Design",
    tagline: "Photoshop, Premiere Pro, Illustrator & 20+ apps, 100GB cloud.",
    description: "Full Adobe Creative Cloud access — Photoshop, Premiere Pro, After Effects, Illustrator and the rest of the suite, with 100GB cloud storage.",
    features: ["20+ Adobe apps included", "Photoshop + Premiere Pro", "100GB cloud storage", "Your own Adobe ID", "Replacement warranty included"], badge: "Pro Pick",
    rating: 4.9, sales: 845, warrantyDays: 30,
    deliveryNote: "Delivered to your email instantly after payment.",
    active: true, featured: false,
    variants: [
      { id: "adobe-cc-1m", label: "1 Month", durationDays: 30, priceNgn: 15000, compareAtNgn: 28000, demoStock: 3, active: true },
      { id: "adobe-cc-12m", label: "1 Year", durationDays: 365, priceNgn: 95000, compareAtNgn: 180000, demoStock: 1, active: true },
    ],
  },
];

export function findVariantIn(products: Product[], variantId: string) {
  for (const p of products) {
    const v = p.variants.find((x) => x.id === variantId);
    if (v) return { product: p, variant: v };
  }
  return null;
}

export const formatNgn = (n: number) => "₦" + n.toLocaleString("en-GB");
/** ₦ formatting for kobo amounts (whole naira unless kobo remain).
 * Client-safe single source; lib/wallet re-exports it server-side. */
export function formatKobo(kobo: number): string {
  const sign = kobo < 0 ? "-" : "";
  const abs = Math.abs(Math.round(kobo));
  const rem = abs % 100;
  return `${sign}₦${Math.floor(abs / 100).toLocaleString("en-GB")}${rem ? `.${String(rem).padStart(2, "0")}` : ""}`;
}
export const activeVariants = (p: Product) => p.variants.filter((v) => v.active);
export const minPrice = (p: Product) => {
  const vs = activeVariants(p);
  return vs.length ? Math.min(...vs.map((v) => v.priceNgn)) : 0;
};

/**
 * Storefront catalogue shape: strip placeholder rating/sales
 * (never displayed) and the heavy detail fields the shelf/cards/
 * cart never render (description, features, delivery note, legacy
 * emoji/gradient, demo stock). The product page reads the full
 * record server-side, so nothing visible changes — the catalogue
 * payload just stops carrying text nobody downloads on purpose.
 */
export const publicProduct = (p: Product): Product => {
  const {
    description: _d, features: _f, deliveryNote: _n,
    emoji: _e, gradient: _g, ...rest
  } = p;
  return {
    ...rest,
    description: "",
    features: [],
    deliveryNote: "",
    rating: 0,
    sales: 0,
    variants: p.variants.map(({ demoStock: _s, ...v }) => v),
  };
};
