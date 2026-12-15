import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { clientIp, enforceRateLimits, rateLimitedResponse } from "@/lib/rate-limit";
import { isSupabaseMode, slugify } from "@/lib/store";
import { sbStorage, supabasePublicObjectUrl } from "@/lib/supabase";
import { logAdminAudit } from "@/lib/admin-audit";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/products/logo (multipart: file, slug?, name?)
 * Admin-only product logo upload.
 *
 * The client already centre-crops square + compresses raster images
 * to <= ~200KB; the server re-validates everything anyway:
 *  - size cap, declared type AND magic bytes must agree
 *    (PNG / JPEG / WebP / SVG only)
 *  - SVG is rejected if it carries script, foreignObject, event
 *    handlers, javascript: URLs or entity declarations
 * Supabase mode: ensures the public `product-logos` bucket exists
 * (created via the Storage API with the service-role key when
 * missing), uploads the file, returns its public URL. The product
 * form then saves that URL into products.logo_url (see
 * supabase/product-logo.sql; before that SQL runs the save still
 * works, the logo just is not persisted yet).
 * Demo mode: returns a data URL; the in-memory product keeps it.
 */
const BUCKET = "product-logos";
const MAX_BYTES = 300 * 1024; // client target is ~200KB; small headroom
const ALLOWED = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const RULE = { limit: 30, windowMs: 15 * 60_000 }; // 30 uploads / IP / 15 min

type LogoKind = { mime: string; ext: string };

function sniff(bytes: Uint8Array, declared: string): LogoKind | null {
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
  if (declared === "image/svg+xml") {
    const text = new TextDecoder().decode(bytes.slice(0, 4096));
    if (/^\s*(<\?xml[^>]*\?>\s*)?(<!doctype[^>]*>\s*)?<svg[\s>]/i.test(text))
      return { mime: "image/svg+xml", ext: "svg" };
  }
  return null;
}

/** Reject (never rewrite) an SVG that could run script in a browser. */
function svgProblem(bytes: Uint8Array): string | null {
  const text = new TextDecoder().decode(bytes);
  if (/<!entity/i.test(text)) return "SVG entity declarations are not allowed.";
  if (/<\s*(script|foreignObject|iframe|object|embed|form|a)\b/i.test(text))
    return "That SVG contains active content and was rejected.";
  if (/\son\w+\s*=/i.test(text))
    return "That SVG contains event handlers and was rejected.";
  if (/javascript\s*:/i.test(text) || /data\s*:\s*text\/html/i.test(text))
    return "That SVG contains unsafe links and was rejected.";
  if (/\b(?:href|xlink:href)\s*=\s*["']\s*(?:https?:)?\/\//i.test(text))
    return "That SVG references external files and was rejected.";
  if (/<\s*style\b[^>]*>[\s\S]*?(expression\s*\(|url\s*\()/i.test(text))
    return "That SVG contains unsafe styles and was rejected.";
  return null;
}

async function ensureBucket(): Promise<void> {
  const existing = await sbStorage(`bucket/${BUCKET}`);
  if (existing.status === 200) {
    // Make sure a pre-existing bucket is public + capped as expected.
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
  // 400/409 = another request created it first; anything else is real.
  if (created.status >= 400 && ![400, 409].includes(created.status))
    throw new Error(`Could not create the ${BUCKET} storage bucket (${created.status}).`);
}

export async function POST(req: Request) {
  if (!(await isAdmin()))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const blocked = enforceRateLimits([
    { key: `admin-logo:ip:${clientIp(req)}`, rule: RULE },
  ]);
  if (blocked) return rateLimitedResponse(blocked, "Too many logo uploads. Please wait a few minutes.");

  try {
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File))
      return NextResponse.json({ error: "Choose a logo image to upload." }, { status: 400 });
    if (file.size === 0 || file.size > MAX_BYTES)
      return NextResponse.json(
        { error: "Logo must be 300KB or smaller (the uploader compresses to about 200KB)." },
        { status: 400 }
      );
    const declared = (file.type || "").toLowerCase();
    if (!ALLOWED.includes(declared))
      return NextResponse.json(
        { error: "Logo must be a PNG, JPG, WebP or SVG image." },
        { status: 400 }
      );
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniff(bytes, declared);
    if (!kind)
      return NextResponse.json(
        { error: "That file does not look like the image type it claims to be." },
        { status: 400 }
      );
    if (kind.ext === "svg") {
      const problem = svgProblem(bytes);
      if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    }

    if (!isSupabaseMode()) {
      // Demo: hand back a data URL the in-memory product can keep.
      let binary = "";
      for (let i = 0; i < bytes.length; i += 0x8000)
        binary += String.fromCharCode(...bytes.slice(i, i + 0x8000));
      await logAdminAudit(req, "product_logo_uploaded", `demo ${kind.ext}`);
      return NextResponse.json({
        ok: true,
        demo: true,
        logoUrl: `data:${kind.mime};base64,${btoa(binary)}`,
      });
    }

    const base = slugify(
      String(form?.get("slug") || form?.get("name") || "product")
    ).slice(0, 40);
    const unique = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const objectPath = `${base}-${unique}.${kind.ext}`;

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
      console.error("[admin/logo] upload failed:", uploaded.status, uploaded.text.slice(0, 300));
      return NextResponse.json(
        { error: "Logo upload failed — please try again." },
        { status: 502 }
      );
    }
    await logAdminAudit(req, "product_logo_uploaded", objectPath);
    return NextResponse.json({
      ok: true,
      logoUrl: supabasePublicObjectUrl(BUCKET, objectPath),
    });
  } catch (e) {
    console.error("[admin/logo] failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Logo upload failed — please try again." },
      { status: 500 }
    );
  }
}
