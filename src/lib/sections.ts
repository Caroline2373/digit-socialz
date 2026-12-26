import { redirect } from "next/navigation";
import { isAdmin } from "./admin-auth";
import { isSupabaseConfigured, sbSelect, sbUpsert } from "./supabase";

/**
 * Admin section visibility (2026-12-26): the owner can hide any
 * storefront section completely from customers/guests and bring it
 * back from /ds-control → Settings, with no deploy.
 *
 * Storage reuses the existing key/value settings table
 * (public.smm_settings, key "sections") so no SQL migration is
 * needed — that table is already live and service-role only.
 *
 * Launch defaults: Products OFF (on hold), Data & airtime ON,
 * Boost ON, Seller stores ON, Support ON. A stored value always
 * wins over the default, so flipping Products on in admin is the
 * launch switch.
 *
 * Enforcement is server-side: hidden section pages redirect home
 * silently (no 404 shown), customer APIs stay blocked (404), and nav/home/search/bag entry
 * points are not rendered. Admin sessions bypass the gate so the
 * owner can preview a hidden section before launching it.
 */
export * from "./sections-shared";
import { DEFAULT_SECTIONS, SECTION_KEYS, type SectionKey, type SectionVisibility } from "./sections-shared";

const normalize = (stored: any): SectionVisibility => {
  const out = { ...DEFAULT_SECTIONS };
  for (const k of SECTION_KEYS) if (typeof stored?.[k] === "boolean") out[k] = stored[k];
  return out;
};

// Short in-memory cache: layout + page + bootstrap would otherwise
// each hit Supabase per request. Admin saves clear it instantly;
// other instances pick the change up within the TTL.
const g = globalThis as any;
const cache: { value: SectionVisibility | null; at: number } = (g.__sectionsCache ??= { value: null, at: 0 });
const TTL_MS = 15_000;

export async function getSections(): Promise<SectionVisibility> {
  if (cache.value && Date.now() - cache.at < TTL_MS) return cache.value;
  let value = { ...DEFAULT_SECTIONS };
  if (isSupabaseConfigured()) {
    try {
      const rows = await sbSelect("smm_settings", { select: "value", key: "eq.sections", limit: "1" });
      value = normalize(rows[0]?.value);
    } catch (e) {
      // Fail to launch defaults (Products hidden), never fail open
      // into showing a section the owner put on hold.
      console.error("[sections] load failed, using defaults:", e instanceof Error ? e.message : e);
    }
  }
  cache.value = value;
  cache.at = Date.now();
  return value;
}

export async function saveSections(patch: Partial<SectionVisibility>): Promise<SectionVisibility> {
  const current = await getSections();
  const next = normalize({ ...current, ...patch });
  if (isSupabaseConfigured()) {
    await sbUpsert("smm_settings", [{ key: "sections", value: next, updated_at: new Date().toISOString() }], "key");
  }
  cache.value = next;
  cache.at = Date.now();
  return next;
}

/** True when the section is visible to this visitor (admin preview bypass). */
export async function sectionVisible(key: SectionKey): Promise<boolean> {
  const sections = await getSections();
  if (sections[key]) return true;
  return isAdmin().catch(() => false);
}

/** Page gate: hidden section redirects home silently. */
export async function requireSection(key: SectionKey): Promise<void> {
  if (!(await sectionVisible(key))) redirect("/");
}

/** API gate: returns a 404 Response when hidden, else null. */
export async function sectionApiGate(key: SectionKey): Promise<Response | null> {
  if (await sectionVisible(key)) return null;
  return Response.json(
    { error: "This section is not available right now." },
    { status: 404, headers: { "Cache-Control": "no-store" } },
  );
}
