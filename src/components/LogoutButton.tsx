"use client";

import { useState } from "react";

/** Logs the customer out (clears session cookies) and navigates away. */
export default function LogoutButton({
  redirectTo = "/",
  className = "btn-ghost",
}: {
  redirectTo?: string;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);

  async function onLogout() {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Cookies are cleared server-side on success; if the request
      // itself failed, still navigate — /api/auth/me stays the truth.
    }
    window.location.href = redirectTo;
  }

  return (
    <button type="button" className={className} onClick={onLogout} disabled={busy}>
      {busy ? "Logging out..." : "Log out"}
    </button>
  );
}
