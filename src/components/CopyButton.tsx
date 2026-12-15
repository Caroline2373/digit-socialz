"use client";
import { useState } from "react";
import { CheckIcon, CopyIcon } from "./icons";
export default function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button"
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/[.1] bg-white/[.04] px-4 py-1.5 text-xs font-extrabold text-zinc-200 transition duration-300 hover:border-flame-500/50 hover:text-white active:scale-95"
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); } catch { /* clipboard unavailable */ }
        setDone(true); setTimeout(() => setDone(false), 2000);
      }}>
      {done ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />}
      {done ? "Copied" : "Copy"}
    </button>
  );
}
