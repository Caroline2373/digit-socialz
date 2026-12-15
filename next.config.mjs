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
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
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
