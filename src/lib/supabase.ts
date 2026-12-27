/**
 * Minimal server-side Supabase (PostgREST) client.
 *
 * Why not @supabase/supabase-js? Everything this store needs is plain
 * REST + RPC over fetch, so a tiny client avoids a new dependency (and
 * its version churn) while keeping full control over caching/headers.
 * The secret/service-role key bypasses RLS, so this module must ONLY
 * ever be imported by server code (API routes / server components).
 * It is never imported by client components, and the key has no
 * NEXT_PUBLIC_ prefix, so it cannot leak into the browser bundle.
 *
 * Key formats (both go in SUPABASE_SERVICE_ROLE_KEY):
 *  - New Supabase API keys: secret key "sb_secret_..." (Settings ->
 *    API Keys -> Secret keys). These are NOT JWTs: send them in the
 *    `apikey` header ONLY. Sending one as `Authorization: Bearer`
 *    makes PostgREST reject the request (Bearer expects a JWT).
 *  - Legacy service_role key: a JWT ("eyJ..."). Send it in BOTH
 *    `apikey` and `Authorization: Bearer`, as before.
 */

/**
 * Clean an env value pasted into a hosting dashboard: strip surrounding
 * whitespace/newlines and one pair of surrounding quotes — both are
 * common copy-paste accidents that otherwise break auth silently.
 */
export const cleanEnv = (v: string | undefined): string => {
  let s = (v ?? "").trim();
  if (s.length >= 2 && ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))))
    s = s.slice(1, -1).trim();
  return s;
};

// Accept either the project URL (https://<ref>.supabase.co) or the Data API
// URL shown in the dashboard (…/rest/v1) — normalise to the project URL.
const url = () =>
  cleanEnv(process.env.SUPABASE_URL).replace(/\/+$/, "").replace(/\/rest\/v1$/, "");
const serviceKey = () => cleanEnv(process.env.SUPABASE_SERVICE_ROLE_KEY);

/** True when production persistence is configured. */
export const isSupabaseConfigured = () => Boolean(url() && serviceKey());

/** Diagnostics for /api/health — shape only, never the values. */
export const supabaseDiagnostics = () => {
  const key = serviceKey();
  return {
    urlSet: Boolean(url()),
    // A real project URL is https://<ref>.supabase.co (…/rest/v1 also OK,
    // it is stripped above). Anything else is almost certainly a bad paste.
    urlLooksValid: /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url()),
    keySet: Boolean(key),
    // "publishable" here means the wrong key was pasted (needs sb_secret_).
    keyFormat: !key
      ? "missing"
      : key.startsWith("sb_secret_")
        ? "sb_secret"
        : key.startsWith("sb_publishable_")
          ? "sb_publishable"
          : key.startsWith("eyJ")
            ? "legacy_jwt"
            : "other",
  } as const;
};

export class SupabaseError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "SupabaseError";
    this.status = status;
    this.code = code;
  }
}

interface SbOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  /** Query string params, e.g. { slug: "eq.capcut-pro", select: "*" } */
  query?: Record<string, string>;
  body?: unknown;
  /** Extra Prefer header values, e.g. "return=representation" */
  prefer?: string;
}

/**
 * One PostgREST request. `path` is a table name ("products") or an RPC
 * ("rpc/fulfill_order"). Returns parsed JSON (or null for empty bodies).
 * Throws SupabaseError with the Postgres/PostgREST message on failure.
 */
export async function sb<T = any>(path: string, opts: SbOptions = {}): Promise<T> {
  if (!isSupabaseConfigured())
    throw new Error("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing).");
  const qs = opts.query ? `?${new URLSearchParams(opts.query).toString()}` : "";
  const key = serviceKey();
  // New-style keys (sb_secret_... / sb_publishable_...) are not JWTs:
  // apikey header only, no Authorization. Legacy JWT keys (eyJ...)
  // keep the classic apikey + Bearer pair.
  const isNewStyleKey = key.startsWith("sb_secret_") || key.startsWith("sb_publishable_");
  const res = await fetch(`${url()}/rest/v1/${path}${qs}`, {
    method: opts.method ?? "GET",
    headers: {
      apikey: key,
      ...(isNewStyleKey ? {} : { Authorization: `Bearer ${key}` }),
      "Content-Type": "application/json",
      ...(opts.prefer ? { Prefer: opts.prefer } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    cache: "no-store", // catalog/stock/orders must never be served stale
    signal: AbortSignal.timeout(15_000),
  });
  const text = await res.text();
  let json: any = null;
  if (text) {
    try { json = JSON.parse(text); } catch { /* non-JSON error body */ }
  }
  if (!res.ok) {
    const msg = json?.message || text || res.statusText;
    console.error(`[supabase] ${opts.method ?? "GET"} ${path} -> ${res.status}: ${msg}`);
    throw new SupabaseError(`Database error (${res.status}): ${msg}`, res.status, json?.code);
  }
  return json as T;
}

/** SELECT rows from a table. */
export const sbSelect = <T = any>(table: string, query: Record<string, string> = {}) =>
  sb<T[]>(table, { query });

/** Exact row count via PostgREST count=exact (HEAD, no rows transferred).
 *  Needed because PostgREST caps row responses at 1000 by default, so
 *  counting a fetched page silently undercounts large catalogs. */
export async function sbCount(table: string, query: Record<string, string> = {}): Promise<number> {
  const qs = new URLSearchParams({ ...query, select: query.select ?? "*" }).toString();
  const key = serviceKey();
  const isNewStyleKey = key.startsWith("sb_secret_") || key.startsWith("sb_publishable_");
  const res = await fetch(`${url()}/rest/v1/${table}?${qs}`, {
    method: "HEAD",
    headers: { apikey: key, ...(isNewStyleKey ? {} : { Authorization: `Bearer ${key}` }),
      Prefer: "count=exact", Range: "0-0" },
    cache: "no-store", signal: AbortSignal.timeout(15_000),
  });
  const range = res.headers.get("content-range") ?? "";
  const total = Number(range.split("/")[1]);
  if (!res.ok || !Number.isFinite(total)) throw new SupabaseError(`Count failed (${res.status})`, res.status);
  return total;
}

/** INSERT one or more rows, returning the inserted rows. */
export const sbInsert = <T = any>(table: string, rows: unknown, query: Record<string, string> = {}, prefer = "return=representation") =>
  sb<T[]>(table, { method: "POST", query, body: rows, prefer });

/** UPSERT rows on a unique column (e.g. variants.sku), returning rows. */
export const sbUpsert = <T = any>(table: string, rows: unknown, onConflict: string) =>
  sbInsert<T>(table, rows, { on_conflict: onConflict }, "resolution=merge-duplicates,return=representation");

/** UPSERT without returning rows (large catalog syncs: avoids huge
 *  representation payloads blowing Worker time/subrequest budgets). */
export const sbUpsertMinimal = <T = any>(table: string, rows: unknown, onConflict: string) =>
  sbInsert<T>(table, rows, { on_conflict: onConflict }, "resolution=merge-duplicates,return=minimal");

/** INSERT, silently skipping rows that conflict (idempotent seeding). */
export const sbInsertIgnore = (table: string, rows: unknown, onConflict: string) =>
  sbInsert(table, rows, { on_conflict: onConflict }, "resolution=ignore-duplicates,return=representation");

/** UPDATE rows matching the query filters, returning updated rows. */
export const sbUpdate = <T = any>(table: string, query: Record<string, string>, patch: unknown) =>
  sb<T[]>(table, { method: "PATCH", query, body: patch, prefer: "return=representation" });

/** DELETE rows matching the query filters. */
export const sbDelete = (table: string, query: Record<string, string>) =>
  sb(table, { method: "DELETE", query, prefer: "return=minimal" });

/** Call a Postgres function via RPC. */
export const sbRpc = <T = any>(fn: string, args: Record<string, unknown> = {}) =>
  sb<T>(`rpc/${fn}`, { method: "POST", body: args });

/* ================= Storage (product logos) =================
 * Same service-role credentials as PostgREST above, against the
 * Storage API. Server-side only, like everything in this module.
 */

export interface SbStorageResult {
  status: number;
  json: any;
  text: string;
}

/** One Storage API request. `path` is e.g. "bucket/product-logos"
 *  or "object/product-logos/<file>". Never throws on HTTP errors —
 *  callers decide (bucket-missing is an expected branch). */
export async function sbStorage(
  path: string,
  opts: {
    method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
    body?: BodyInit;
    contentType?: string;
    headers?: Record<string, string>;
  } = {}
): Promise<SbStorageResult> {
  if (!isSupabaseConfigured())
    throw new Error("Supabase is not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing).");
  const key = serviceKey();
  const isNewStyleKey = key.startsWith("sb_secret_") || key.startsWith("sb_publishable_");
  const res = await fetch(`${url()}/storage/v1/${path}`, {
    method: opts.method ?? "GET",
    headers: {
      apikey: key,
      ...(isNewStyleKey ? {} : { Authorization: `Bearer ${key}` }),
      ...(opts.contentType ? { "Content-Type": opts.contentType } : {}),
      ...(opts.headers ?? {}),
    },
    body: opts.body,
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let json: any = null;
  if (text) {
    try { json = JSON.parse(text); } catch { /* non-JSON body */ }
  }
  return { status: res.status, json, text };
}

/** Public URL for an object in a public bucket. */
export const supabasePublicObjectUrl = (bucket: string, objectPath: string): string =>
  `${url()}/storage/v1/object/public/${bucket}/${objectPath
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`;
