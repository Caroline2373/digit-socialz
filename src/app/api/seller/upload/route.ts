import { NextResponse } from "next/server";
import { sectionApiGate } from "@/lib/sections";
import { getCurrentCustomer } from "@/lib/customer-auth";
import { getStoreForOwner } from "@/lib/seller-stores";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { sbStorage, supabasePublicObjectUrl } from "@/lib/supabase";
export const dynamic = "force-dynamic";
/** Seller logo/product photo upload (own store only, magic-byte
 * checked PNG/JPEG/WebP, 1MB max). Returns public URL. */
const BUCKET = "seller-images"; const MAX = 1024 * 1024;
const ALLOWED = ["image/png", "image/jpeg", "image/webp"];
function sniff(b: Uint8Array, declared: string) {
  const starts = (...sig: number[]) => sig.every((x, i) => b[i] === x);
  if (starts(0x89, 0x50, 0x4e, 0x47) && declared === "image/png") return { mime: "image/png", ext: "png" };
  if (starts(0xff, 0xd8, 0xff) && declared === "image/jpeg") return { mime: "image/jpeg", ext: "jpg" };
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...b.slice(8, 12)) === "WEBP" && declared === "image/webp")
    return { mime: "image/webp", ext: "webp" };
  return null;
}
export async function POST(req: Request) {
  const sectionGate = await sectionApiGate("seller"); if (sectionGate) return sectionGate;
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const limited = enforceRateLimits([
    { key: `seller-upload:${customer.id}`, rule: { limit: 30, windowMs: 15 * 60_000 } },
    { key: `seller-upload-ip:${clientIp(req)}`, rule: { limit: 60, windowMs: 15 * 60_000 } }]);
  if (limited) return rateLimitedResponse(limited, "Too many uploads. Please wait a few minutes.");
  const store = await getStoreForOwner(customer.id).catch(() => null);
  if (!store) return NextResponse.json({ error: "Create your store first." }, { status: 400 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0 || file.size > MAX)
    return NextResponse.json({ error: "Choose a PNG, JPG or WebP image up to 1MB." }, { status: 400 });
  const declared = (file.type || "").toLowerCase();
  if (!ALLOWED.includes(declared))
    return NextResponse.json({ error: "Image must be PNG, JPG or WebP." }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes, declared);
  if (!kind) return NextResponse.json({ error: "That file does not look like the image type it claims to be." }, { status: 400 });
  const existing = await sbStorage(`bucket/${BUCKET}`);
  if (existing.status !== 200) {
    const created = await sbStorage("bucket", { method: "POST", contentType: "application/json",
      body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true, file_size_limit: MAX, allowed_mime_types: ALLOWED }) });
    if (created.status >= 400 && ![400, 409].includes(created.status))
      return NextResponse.json({ error: "Upload setup failed. Try an image link instead." }, { status: 502 });
  }
  const objectPath = `${store.id}/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}.${kind.ext}`;
  const uploaded = await sbStorage(`object/${BUCKET}/${objectPath}`, { method: "POST",
    contentType: kind.mime, headers: { "x-upsert": "false", "cache-control": "public, max-age=31536000, immutable" }, body: bytes });
  if (uploaded.status >= 400)
    return NextResponse.json({ error: "Upload failed — please try again." }, { status: 502 });
  return NextResponse.json({ ok: true, url: supabasePublicObjectUrl(BUCKET, objectPath) });
}
