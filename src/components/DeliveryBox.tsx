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
    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold text-zinc-900">{title}</p>
        <button type="button" onClick={copy}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition active:scale-[.97] ${
            copied ? "bg-emerald-700 text-white" : "bg-zinc-950 text-white hover:bg-zinc-800"}`}>
          {copied ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <textarea readOnly rows={rows} value={secret} aria-label={`${title} login details`}
        onClick={(e) => e.currentTarget.select()}
        onFocus={(e) => e.currentTarget.select()}
        className="mt-3 w-full resize-none rounded-xl border border-zinc-200 bg-white px-3.5 py-3 font-mono text-[13px] leading-relaxed text-zinc-900 outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15" />
      <p className="mt-2 text-xs text-zinc-500">Tap the box to select all, or use Copy. Keep these details private.</p>
    </div>
  );
}
