"use client";

import { useState } from "react";
import { LogoutIcon } from "./icons";
import AsyncButton from "./AsyncButton";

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
    <AsyncButton
      type="button"
      className={className}
      onClick={onLogout}
      busy={busy}
      busyLabel="Logging out…"
    >
      <LogoutIcon className="h-4 w-4" /> Log out
    </AsyncButton>
  );
}
