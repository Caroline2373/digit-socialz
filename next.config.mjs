import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

/** @type {import('next').NextConfig} */
const nextConfig = {};
export default nextConfig;

// Cloudflare bindings during `next dev` only — no effect on
// production builds (Netlify or Cloudflare).
if (process.env.NODE_ENV === "development") {
  initOpenNextCloudflareForDev();
}
