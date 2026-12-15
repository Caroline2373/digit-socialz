import { redirect } from "next/navigation";

// Dynamic so the redirect is a real 307, not a prerendered
// 200 meta-refresh page.
export const dynamic = "force-dynamic";

/**
 * Diagnostic page retired: the Chrome Android wallet glitch is
 * fixed and the user asked for the stripping-era features to be
 * removed. The file stays only because snapshot pushes cannot
 * delete remote files. It redirects home (notFound() would stream
 * the 404 body with a 200 status behind the root loading
 * boundary, which is worse than a clean redirect).
 */
export default function PlainTestPage() {
  redirect("/");
}
