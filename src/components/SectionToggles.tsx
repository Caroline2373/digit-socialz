"use client";
import { useState } from "react";
import AdminToggle from "./AdminToggle";
import { SECTION_KEYS, SECTION_LABELS, type SectionKey, type SectionVisibility } from "@/lib/sections-shared";
import { fetchWithTimeout } from "./fetchWithTimeout";

/**
 * Admin section visibility switches (Settings). OFF removes the
 * section completely for customers/guests — pages and APIs 404,
 * nav/home/search entry points disappear. Admin can still preview
 * a hidden section while signed in here.
 */
export default function SectionToggles({ initial }: { initial: SectionVisibility }) {
  const [sections, setSections] = useState<SectionVisibility>(initial);
  const [busy, setBusy] = useState<SectionKey | null>(null);
  const [msg, setMsg] = useState("");

  async function flip(key: SectionKey, value: boolean) {
    setBusy(key);
    setMsg("");
    try {
      const r = await fetchWithTimeout("/api/admin/sections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sections: { [key]: value } }),
      }, 15_000);
      const j = await r.json().catch(() => ({}));
      if (!r.ok || !j.sections) throw new Error(j.error || "Save failed");
      setSections(j.sections);
      setMsg(`${SECTION_LABELS[key].label} is now ${value ? "ON — visible to customers" : "OFF — hidden completely"}.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Save failed. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="card admin-section-card">
      <h2>Website sections</h2>
      <p className="admin-help">
        Switch a section OFF to remove it completely for customers and guests — its pages,
        menus and search entries disappear. You can still preview it while signed in as admin.
        Changes apply immediately, no deploy needed.
      </p>
      <div>
        {SECTION_KEYS.map((k) => (
          <AdminToggle
            key={k}
            label={SECTION_LABELS[k].label}
            help={SECTION_LABELS[k].help}
            checked={sections[k]}
            disabled={busy !== null}
            onChange={(v) => void flip(k, v)}
          />
        ))}
      </div>
      {msg && <p className="admin-help" role="status">{msg}</p>}
    </section>
  );
}
