"use client";
import { useEffect, useState } from "react";
import { MoonIcon, SunIcon } from "./icons";

export type Theme = "dark" | "light";
export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}
export function applyTheme(t: Theme) {
  const root = document.documentElement;
  root.classList.add("theme-fade");
  root.dataset.theme = t;
  try { localStorage.setItem("ds-theme", t); } catch {}
  window.dispatchEvent(new CustomEvent("ds-theme", { detail: t }));
  setTimeout(() => root.classList.remove("theme-fade"), 240);
}
export default function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [theme, setTheme] = useState<Theme>("dark");
  useEffect(() => {
    setTheme(currentTheme());
    const on = (e: Event) => setTheme((e as CustomEvent<Theme>).detail);
    window.addEventListener("ds-theme", on);
    return () => window.removeEventListener("ds-theme", on);
  }, []);
  const next: Theme = theme === "dark" ? "light" : "dark";
  return (
    <button type="button" role="switch" aria-checked={theme === "light"}
      aria-label={`Switch to ${next} theme`}
      onClick={() => { applyTheme(next); setTheme(next); }}
      className={compact
        ? "icon-btn"
        : "flex w-full items-center gap-3 rounded-lg border border-line bg-surface px-3.5 py-3 text-[15px] font-semibold text-cream transition duration-150 hover:border-accent/60"}>
      {theme === "dark" ? <SunIcon className="h-5 w-5 text-accent" /> : <MoonIcon className="h-5 w-5 text-accent" />}
      {!compact && <span className="flex-1 text-left">{theme === "dark" ? "Light theme" : "Dark theme"}</span>}
      {!compact && (
        <span aria-hidden="true" className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 ${theme === "light" ? "bg-accent" : "bg-raised border border-line"}`}>
          <span className="absolute top-0.5 h-5 w-5 rounded-full bg-cream shadow-card transition-transform duration-200" style={{ transform: theme === "light" ? "translateX(22px)" : "translateX(2px)" }} />
        </span>
      )}
    </button>
  );
}
