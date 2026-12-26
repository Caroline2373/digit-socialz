import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin-auth";
import { logAdminAudit } from "@/lib/admin-audit";
import { getSections, saveSections, SECTION_KEYS, type SectionKey, type SectionVisibility } from "@/lib/sections";

export const dynamic = "force-dynamic";
const H = { "Cache-Control": "private, no-store" };

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json({ sections: await getSections() }, { headers: H });
}

export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const b = await req.json().catch(() => ({}));
    const patch: Partial<SectionVisibility> = {};
    for (const k of SECTION_KEYS) {
      if (typeof b?.sections?.[k] === "boolean") patch[k as SectionKey] = b.sections[k];
    }
    if (Object.keys(patch).length === 0)
      return NextResponse.json({ error: "No section change sent." }, { status: 400, headers: H });
    const sections = await saveSections(patch);
    await logAdminAudit(req, "sections_visibility", JSON.stringify(sections)).catch(() => {});
    return NextResponse.json({ ok: true, sections }, { headers: H });
  } catch (e) {
    console.error("[admin/sections] save failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Could not save section visibility. Try again." }, { status: 500, headers: H });
  }
}
