import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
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
