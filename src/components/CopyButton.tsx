"use client";
import { useState } from "react";
export default function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-bold hover:bg-white/20"
      onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); }}>
      {done ? "✅ Copied" : "📋 Copy"}
    </button>
  );
}
