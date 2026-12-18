import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";


// Security headers for every route. CSP notes:
//  - 'unsafe-inline' script/style: Next hydration + the pre-paint
//    theme script are inline; nonces would need middleware on
//    every page. Everything else is locked to self + the two
//    third parties the store actually uses (Turnstile, Paystack).
//  - img-src https: product logos live on Supabase Storage public
//    URLs; data:/blob: cover demo-mode logo previews.
//  - frame-ancestors 'none' + X-Frame-Options: no clickjacking.
//  - HSTS only takes effect over https (the live site); harmless
//    on local http.
const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://challenges.cloudflare.com https://*.supabase.co",
      "frame-src https://challenges.cloudflare.com https://checkout.paystack.com https://*.paystack.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self' https://checkout.paystack.com",
      "object-src 'none'",
    ].join("; "),
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(self)",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    // Smoothness round 2: reuse prefetched/visited pages in the
    // client router cache so repeat taps (Home<->Shop<->Bag<->
    // Purchases<->Wallet) render instantly instead of refetching
    // the whole server page every time. 30s dynamic / 3min static;
    // checkout/order creation always re-validate server-side.
    staleTimes: { dynamic: 30, static: 180 },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
      {
        // Static legal/company pages: no per-user data, so the
        // edge may cache them briefly and revalidate in the
        // background. (Contact excluded — it prefills signed-in
        // customer details.) Browsers still revalidate.
        source: "/(about|privacy|terms|refund-policy)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400",
          },
        ],
      },
      {
        // Hashed build assets never change under the same name, so
        // they can be cached forever; a new deploy gets new hashes.
        // HTML is dynamic and already served
        // "private, no-cache, no-store" by Next (verified live), so
        // a fresh page load always gets the newest build. An already
        // open tab navigating in-app keeps running its loaded JS/CSS
        // until a full reload — there is no service worker.
        source: "/_next/static/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
    ];
  },
};
export default nextConfig;

// Cloudflare bindings during `next dev` only — no effect on
// production builds (Netlify or Cloudflare).
if (process.env.NODE_ENV === "development") {
  initOpenNextCloudflareForDev();
}
