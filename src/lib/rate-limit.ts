/**
 * RATE LIMITING — server-only, in-memory sliding window.
 * -------------------------------------------------------
 * Honest limits of this implementation:
 *  - State lives in this isolate's memory (globalThis). On Cloudflare
 *    Workers each isolate has its own copy, isolates are recycled, and
 *    requests are spread across isolates/colos — so the effective
 *    limit is "per isolate", not global. On Netlify the same applies
 *    per function instance. This is a speed bump against scripted
 *    abuse from one source, NOT a hard quota.
 *  - It is still worth having: it stops the common case (one script,
 *    one IP, hammering signup) at zero cost and with no new infra.
 *    The hard backstops remain Turnstile (signup) and Supabase
 *    GoTrue's own auth rate limits.
 *  - If abuse ever becomes real, replace this with a shared store
 *    (Cloudflare Rate Limiting rules / KV / Durable Object, or an
 *    Upstash-style Redis) behind the same check/record interface.
 *
 * Usage pattern (see /api/auth/signup): checkRateLimit() first
 * (peek, records nothing — a rejected caller must not burn a
 * single-use Turnstile token), verify the captcha, then
 * recordRateLimit() immediately before doing the expensive /
 * abusable work. Note the check→record gap contains an await, so
 * truly concurrent requests can all pass the check before any of
 * them records; per-isolate best effort, as documented above.
 *
 * Keys are hashed before storage so raw IPs/emails are not retained
 * in memory longer than the request, and key length is bounded.
 */

export interface RateLimitRule {
  /** Max recorded attempts allowed inside the window. */
  limit: number;
  /** Sliding window length in milliseconds. */
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  /** Attempts still available in the window (0 when blocked). */
  remaining: number;
  /** Seconds until the oldest attempt leaves the window (0 when allowed). */
  retryAfterSeconds: number;
}

/** Bound memory: at most this many distinct keys are tracked. */
const MAX_KEYS = 10_000;

const g = globalThis as unknown as { __rateLimitDb?: Map<string, number[]> };
const buckets: Map<string, number[]> = (g.__rateLimitDb ??= new Map());

/**
 * cyrb53 hash (two seeds → ~106 bits). Not cryptographic — it only
 * avoids storing raw identifiers and bounds key size. A collision
 * would make two callers share a bucket (false limiting), which is
 * vanishingly unlikely at this width and fails safe.
 */
function hashKey(key: string): string {
  const h = (seed: number): number => {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < key.length; i++) {
      const ch = key.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
  };
  return `${h(0).toString(36)}.${h(1).toString(36)}`;
}

/** Drop timestamps outside the window; delete empty buckets. */
function prune(hashed: string, rule: RateLimitRule, now: number): number[] {
  const cutoff = now - rule.windowMs;
  const kept = (buckets.get(hashed) ?? []).filter((t) => t > cutoff);
  if (kept.length === 0) buckets.delete(hashed);
  else buckets.set(hashed, kept);
  return kept;
}

/**
 * Peek: would one more attempt for `key` be allowed under `rule`?
 * Records nothing. `now` is injectable for tests.
 */
export function checkRateLimit(
  key: string,
  rule: RateLimitRule,
  now: number = Date.now()
): RateLimitResult {
  const attempts = prune(hashKey(key), rule, now);
  if (attempts.length < rule.limit)
    return { allowed: true, remaining: rule.limit - attempts.length, retryAfterSeconds: 0 };
  const oldest = Math.min(...attempts);
  const retryAfterSeconds = Math.max(1, Math.ceil((oldest + rule.windowMs - now) / 1000));
  return { allowed: false, remaining: 0, retryAfterSeconds };
}

/**
 * Record one attempt for `key` under `rule`'s window. Call this
 * after checkRateLimit() passes and any captcha has verified,
 * immediately before the work being protected — so failed captchas
 * and rate-limited callers never consume quota, but every real
 * attempt (success or failure downstream) does.
 */
export function recordRateLimit(
  key: string,
  rule: RateLimitRule,
  now: number = Date.now()
): void {
  const hashed = hashKey(key);
  const attempts = prune(hashed, rule, now);
  attempts.push(now);
  buckets.set(hashed, attempts);
  // Bound memory under key-spraying: evict oldest-inserted buckets.
  // (Map preserves insertion order; re-setting an existing key above
  // does not refresh its position, which is fine for a safety valve.)
  while (buckets.size > MAX_KEYS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
}

/** Test helper: wipe all buckets. Never call from request handlers. */
export function __resetRateLimitsForTests(): void {
  buckets.clear();
}
