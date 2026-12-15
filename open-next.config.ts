import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";

// Digit Socialz pages are force-dynamic (live catalog/stock from
// Supabase) and nothing uses ISR/revalidate, so the read-only
// static-assets incremental cache is sufficient — no R2 bucket to
// create or pay for. If ISR is ever added, switch to
// r2IncrementalCache and add the R2 binding in wrangler.jsonc.
export default defineCloudflareConfig({
  incrementalCache: staticAssetsIncrementalCache,
  enableCacheInterception: true,
});
