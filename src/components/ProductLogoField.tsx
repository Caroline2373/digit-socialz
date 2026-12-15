"use client";
import { useEffect, useRef, useState } from "react";
import ProductLogo from "./ProductLogo";
import { ImageIcon, TrashIcon, UploadIcon } from "./icons";

/**
 * Admin product-logo picker: choose a PNG/JPG/WebP/SVG, see a live
 * round preview, Replace or Remove. Raster images are centre-cropped
 * square and compressed on a client canvas to <= ~200KB before
 * upload (512px WebP, stepping down size/quality, JPEG fallback);
 * SVGs upload as-is (<=200KB, script/event handlers rejected here
 * and again on the server). The server returns the stored logo URL
 * (Supabase Storage public URL, or a data URL in demo mode), which
 * the product form then saves with the product.
 */
const TARGET_BYTES = 200 * 1024;
const MAX_SOURCE_BYTES = 10 * 1024 * 1024;
const ACCEPT = "image/png,image/jpeg,image/webp,image/svg+xml,.svg";

async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file);
    } catch {
      /* fall through to <img> decode */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // Keep the URL alive only for decode; the bitmap is drawn next.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

/** Raised-surface colour from the active theme, for flattening
 * transparency in the JPEG fallback. Falls back to the page
 * background, then transparent — never a pinned colour. */
function raisedSurfaceColor(): string {
  const fromVar = getComputedStyle(document.documentElement)
    .getPropertyValue("--raised")
    .trim();
  if (fromVar) return fromVar;
  return getComputedStyle(document.body).backgroundColor || "transparent";
}

function canvasBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Centre-crop square + compress to <= ~200KB. */
async function processRaster(file: File): Promise<File> {
  const bmp = await loadBitmap(file);
  const srcW = "width" in bmp ? bmp.width : 0;
  const srcH = "height" in bmp ? bmp.height : 0;
  if (!srcW || !srcH) throw new Error("That image could not be read.");
  const side = Math.min(srcW, srcH);
  const sx = Math.floor((srcW - side) / 2);
  const sy = Math.floor((srcH - side) / 2);

  let best: Blob | null = null;
  for (const px of [512, 384, 256, 192]) {
    const canvas = document.createElement("canvas");
    canvas.width = px;
    canvas.height = px;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Image processing is not available here.");
    ctx.drawImage(bmp as CanvasImageSource, sx, sy, side, side, 0, 0, px, px);
    for (const quality of [0.86, 0.76, 0.64, 0.52]) {
      // WebP keeps transparency; where the browser cannot encode it
      // toBlob returns PNG instead, so check the actual type.
      let blob = await canvasBlob(canvas, "image/webp", quality);
      if (!blob || blob.type !== "image/webp") {
        // JPEG fallback: flatten transparency onto the raised surface.
        const flat = document.createElement("canvas");
        flat.width = px;
        flat.height = px;
        const fctx = flat.getContext("2d");
        if (!fctx) break;
        fctx.fillStyle = raisedSurfaceColor();
        fctx.fillRect(0, 0, px, px);
        fctx.drawImage(canvas, 0, 0);
        blob = await canvasBlob(flat, "image/jpeg", quality);
      }
      if (!blob) continue;
      if (!best || blob.size < best.size) best = blob;
      if (blob.size <= TARGET_BYTES) {
        const ext = blob.type === "image/webp" ? "webp" : "jpg";
        return new File([blob], `logo.${ext}`, { type: blob.type });
      }
    }
  }
  if (best && best.size <= TARGET_BYTES * 1.25) {
    const ext = best.type === "image/webp" ? "webp" : "jpg";
    return new File([best], `logo.${ext}`, { type: best.type });
  }
  throw new Error("That image is too detailed to compress under 200KB — try a simpler logo.");
}

export default function ProductLogoField({
  name,
  slug,
  logoUrl,
  onChange,
}: {
  name: string;
  slug?: string;
  logoUrl: string | null;
  onChange: (logoUrl: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");

  useEffect(
    () => () => {
      if (preview?.startsWith("blob:")) URL.revokeObjectURL(preview);
    },
    [preview],
  );

  async function pick(file: File | undefined) {
    if (!file) return;
    setError("");
    setNote("");
    const isSvg =
      file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg");
    const isRaster = ["image/png", "image/jpeg", "image/webp"].includes(file.type);
    if (!isSvg && !isRaster) {
      setError("Choose a PNG, JPG, WebP or SVG image.");
      return;
    }
    if (file.size > MAX_SOURCE_BYTES) {
      setError("That file is over 10MB — choose a smaller image.");
      return;
    }
    if (isSvg && file.size > TARGET_BYTES) {
      setError("SVG logos must be 200KB or smaller.");
      return;
    }
    setBusy(true);
    try {
      let upload = file;
      if (isSvg) {
        const text = await file.text();
        if (
          /<\s*(script|foreignObject|iframe|object|embed)\b/i.test(text) ||
          /\son\w+\s*=/i.test(text) ||
          /javascript\s*:/i.test(text)
        ) {
          throw new Error("That SVG contains scripts or event handlers and was rejected.");
        }
        upload = new File([text], "logo.svg", { type: "image/svg+xml" });
      } else {
        upload = await processRaster(file);
      }
      // Live preview of exactly what will be stored.
      setPreview(URL.createObjectURL(upload));
      const form = new FormData();
      form.append("file", upload);
      if (slug) form.append("slug", slug);
      if (name) form.append("name", name);
      const res = await fetch("/api/admin/products/logo", {
        method: "POST",
        body: form,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.logoUrl)
        throw new Error(json.error || "Logo upload failed — please try again.");
      onChange(json.logoUrl as string);
      setNote(
        json.demo
          ? "Logo ready (demo mode). Save the product to keep it."
          : "Logo uploaded. Save the product to publish it.",
      );
    } catch (e) {
      setPreview(null);
      setError(e instanceof Error ? e.message : "Logo upload failed.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const shown = preview ?? logoUrl;
  return (
    <div className="min-w-0 max-w-full rounded-2xl border border-line bg-surface p-4">
      <p className="flex items-center gap-2 text-sm font-bold text-cream">
        <ImageIcon className="h-4 w-4 text-accent" /> Product logo
      </p>
      <div className="mt-3 flex min-w-0 max-w-full flex-wrap items-center gap-4">
        <ProductLogo name={name || "Product"} logoUrl={shown} size="lg" className="max-w-full" />
        <div className="min-w-0 flex-1">
          <p className="min-w-0 break-words text-[13px] leading-relaxed text-muted">
            {shown
              ? "Shown on product cards, the product page, bag, checkout and orders."
              : "No logo yet — shoppers see a round orange letter badge instead."}{" "}
            PNG, JPG, WebP or SVG. Square crop, compressed to about 200KB.
          </p>
          <div className="mt-3 flex min-w-0 flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className="btn-secondary min-h-11 min-w-0 px-4 py-2 text-sm"
            >
              <UploadIcon className="h-4 w-4" />
              {busy ? "Uploading…" : shown ? "Replace logo" : "Upload logo"}
            </button>
            {shown && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPreview(null);
                  setNote("");
                  setError("");
                  onChange(null);
                }}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-error/30 bg-error/10 px-4 py-2 text-sm font-semibold text-error transition-colors duration-150 hover:bg-error/20 disabled:text-faint"
              >
                <TrashIcon className="h-4 w-4" /> Remove
              </button>
            )}
          </div>
          {note && <p className="mt-2 text-[13px] font-medium text-success">{note}</p>}
          {error && (
            <p role="alert" className="mt-2 text-[13px] font-medium text-error">
              {error}
            </p>
          )}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="sr-only"
        aria-label="Upload product logo"
        onChange={(e) => void pick(e.target.files?.[0])}
      />
    </div>
  );
}
