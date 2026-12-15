"use client";
import { useEffect, useRef, useState } from "react";
import { CheckIcon, CopyIcon } from "./icons";
import { useToast } from "./Toast";
export default function CopyButton({ text }: { text: string }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Clear the reset timer on unmount / repeat taps so it never sets
  // state on an unmounted button or cuts a later "Copied" short.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <button
      type="button"
      className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-4 py-1.5 text-xs font-extrabold transition-colors duration-150 ${done ? "border-success/40 bg-success/10 text-success" : "border-line bg-raised text-cream hover:border-accent/60"}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          toast.error("Copy failed — select the text and copy it manually.");
          return; /* clipboard unavailable: do not claim success */
        }
        toast.success("Copied to clipboard.");
        setDone(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setDone(false), 2000);
      }}
    >
      {done ? (
        <CheckIcon className="tick-pop h-3.5 w-3.5" />
      ) : (
        <CopyIcon className="h-3.5 w-3.5" />
      )}
      {done ? "Copied" : "Copy"}
    </button>
  );
}
