import { NextResponse } from "next/server";
import {
  getCurrentCustomer,
  isDemoAuth,
  setCustomerAvatar,
} from "@/lib/customer-auth";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { sbStorage, supabasePublicObjectUrl } from "@/lib/supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const headers = { "Cache-Control": "private, no-store" };

/**
 * POST /api/account/profile/avatar (multipart: file)
 * DELETE /api/account/profile/avatar  (remove picture)
 *
 * Own account only: the storage path and metadata update always use
 * the signed-in customer's id from the session, never request input.
 * The client centre-crops square + compresses to ~256px; the server
 * re-validates size, declared type AND magic bytes (PNG/JPEG/WebP
 * only — no SVG, so no script-bearing avatar can be stored).
 * Supabase mode: ensures the public `profile-avatars` bucket exists
 * (same pattern as product-logos), uploads, saves the public URL to
 * user_metadata.avatar_url. No SQL step. Demo mode: data URL.
 */
const BUCKET = "profile-avatars";
const MAX_BYTES = 300 * 1024;
const ALLOWED = ["image/png", "image/jpeg", "image/webp"];

function sniff(bytes: Uint8Array, declared: string): { mime: string; ext: string } | null {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  if (starts(0x89, 0x50, 0x4e, 0x47) && declared === "image/png")
    return { mime: "image/png", ext: "png" };
  if (starts(0xff, 0xd8, 0xff) && declared === "image/jpeg")
    return { mime: "image/jpeg", ext: "jpg" };
  if (
    bytes.length > 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP" &&
    declared === "image/webp"
  )
    return { mime: "image/webp", ext: "webp" };
  return null;
}

async function ensureBucket(): Promise<void> {
  const existing = await sbStorage(`bucket/${BUCKET}`);
  if (existing.status === 200) {
    if (existing.json?.public !== true) {
      await sbStorage(`bucket/${BUCKET}`, {
        method: "PUT",
        contentType: "application/json",
        body: JSON.stringify({
          public: true,
          file_size_limit: MAX_BYTES,
          allowed_mime_types: ALLOWED,
        }),
      });
    }
    return;
  }
  const created = await sbStorage("bucket", {
    method: "POST",
    contentType: "application/json",
    body: JSON.stringify({
      id: BUCKET,
      name: BUCKET,
      public: true,
      file_size_limit: MAX_BYTES,
      allowed_mime_types: ALLOWED,
    }),
  });
  if (created.status >= 400 && ![400, 409].includes(created.status))
    throw new Error(`Could not create the ${BUCKET} storage bucket (${created.status}).`);
}

export async function POST(req: Request) {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer)
    return NextResponse.json({ error: "Please log in first." }, { status: 401, headers });
  const blocked = enforceRateLimits([
    { key: `profile-avatar:${customer.id}`, rule: { limit: 15, windowMs: 15 * 60_000 } },
    { key: `profile-avatar-ip:${clientIp(req)}`, rule: { limit: 30, windowMs: 15 * 60_000 } },
  ]);
  if (blocked) return rateLimitedResponse(blocked, "Too many uploads. Please wait a few minutes.");

  try {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File))
      return NextResponse.json({ error: "Choose a picture to upload." }, { status: 400, headers });
    if (file.size === 0 || file.size > MAX_BYTES)
      return NextResponse.json(
        { error: "Picture is too large. Choose a smaller image and try again." },
        { status: 400, headers },
      );
    const declared = (file.type || "").toLowerCase();
    if (!ALLOWED.includes(declared))
      return NextResponse.json(
        { error: "Picture must be a PNG, JPG or WebP image." },
        { status: 400, headers },
      );
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniff(bytes, declared);
    if (!kind)
      return NextResponse.json(
        { error: "That file does not look like the image type it claims to be." },
        { status: 400, headers },
      );

    let avatarUrl: string;
    if (isDemoAuth()) {
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000)
        binary += String.fromCharCode(...bytes.slice(i, i + 0x8000));
      avatarUrl = `data:${kind.mime};base64,${btoa(binary)}`;
    } else {
      // Path is namespaced by the session's own account id.
      const safeId = customer.id.replace(/[^A-Za-z0-9-]/g, "");
      const unique = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
      const objectPath = `${safeId}/avatar-${unique}.${kind.ext}`;
      await ensureBucket();
      const uploaded = await sbStorage(`object/${BUCKET}/${objectPath}`, {
        method: "POST",
        contentType: kind.mime,
        headers: {
          "x-upsert": "false",
          "cache-control": "public, max-age=31536000, immutable",
        },
        body: bytes,
      });
      if (uploaded.status >= 400) {
        console.error("[profile/avatar] upload failed:", uploaded.status, uploaded.text.slice(0, 300));
        return NextResponse.json(
          { error: "Picture upload failed — please try again." },
          { status: 502, headers },
        );
      }
      avatarUrl = supabasePublicObjectUrl(BUCKET, objectPath);
    }

    const saved = await setCustomerAvatar(avatarUrl);
    if (!saved.ok)
      return NextResponse.json({ error: saved.error }, { status: saved.status, headers });
    return NextResponse.json({ ok: true, user: saved.user }, { headers });
  } catch (e) {
    console.error("[profile/avatar] failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Picture upload failed — please try again." },
      { status: 500, headers },
    );
  }
}

export async function DELETE() {
  const customer = await getCurrentCustomer({ allowRefresh: true });
  if (!customer)
    return NextResponse.json({ error: "Please log in first." }, { status: 401, headers });
  const saved = await setCustomerAvatar(null);
  if (!saved.ok)
    return NextResponse.json({ error: saved.error }, { status: saved.status, headers });
  return NextResponse.json({ ok: true, user: saved.user }, { headers });
}
