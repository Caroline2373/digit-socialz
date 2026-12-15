"use client";
import { useState } from "react";
import { CheckIcon, CopyIcon } from "./icons";

/**
 * Delivered login/account details in a read-only textbox with a Copy
 * button — click the box to select all, or tap Copy. Used on the order
 * page, track result and account order detail.
 */
export default function DeliveryBox({ title, secret }: { title: string; secret: string }) {
  const [copied, setCopied] = useState(false);
  const rows = Math.min(6, Math.max(2, secret.split("\n").length));

  async function copy() {
    try {
      await navigator.clipboard.writeText(secret);
    } catch {
      // Fallback for older browsers / denied clipboard permission.
      const ta = document.createElement("textarea");
      ta.value = secret;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="rounded-[1.4rem] border border-flame-500/25 bg-flame-500/[.06] p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-extrabold text-white">{title}</p>
        <button type="button" onClick={copy}
          className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-extrabold transition duration-300 active:scale-95 ${
            copied ? "bg-gradient-to-r from-flame-500 to-amber-500 text-white shadow-glow" : "bg-white text-zinc-950 hover:bg-flame-500 hover:text-white"}`}>
          {copied ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <textarea readOnly rows={rows} value={secret} aria-label={`${title} login details`}
        onClick={(e) => e.currentTarget.select()}
        onFocus={(e) => e.currentTarget.select()}
        className="mt-3 w-full resize-none rounded-2xl border border-white/[.1] bg-black/40 px-3.5 py-3 font-mono text-base leading-relaxed sm:text-[13px] text-flame-100 outline-none transition focus:border-flame-500/60 focus:ring-4 focus:ring-flame-500/15" />
      <p className="mt-2 text-xs text-zinc-500">Tap the box to select all, or use Copy. Keep these details private.</p>
    </div>
  );
}
