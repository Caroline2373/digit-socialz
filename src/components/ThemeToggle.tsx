"use client";
import { useEffect, useRef, useState } from "react";
import { MoonIcon, PhoneIcon, SunIcon } from "./icons";

/**
 * Appearance control: Light / Dark / System.
 * Preference persists as ds-theme-pref (light|dark|system); the
 * resolved theme is mirrored to legacy ds-theme and to
 * <html data-theme> (+ data-theme-pref), matching the pre-paint
 * script in layout.tsx. "System" follows prefers-color-scheme live.
 * Instances (drawer, More sheet, account) stay in sync via the
 * "ds-theme" CustomEvent and the storage event (other tabs).
 */
export type Theme = "dark" | "light";
export type ThemePref = Theme | "system";

const PREF_KEY = "ds-theme-pref";
const LEGACY_KEY = "ds-theme";
const EVENT = "ds-theme";

function systemTheme(): Theme {
  return window.matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
}
export function resolveTheme(pref: ThemePref): Theme {
  return pref === "system" ? systemTheme() : pref;
}
export function currentTheme(): Theme {
  return document.documentElement.dataset.theme === "light"
    ? "light"
    : "dark";
}
export function currentPref(): ThemePref {
  const fromDom = document.documentElement.dataset.themePref;
  if (fromDom === "light" || fromDom === "dark" || fromDom === "system")
    return fromDom;
  try {
    const p = localStorage.getItem(PREF_KEY);
    if (p === "light" || p === "dark" || p === "system") return p;
    const legacy = localStorage.getItem(LEGACY_KEY);
    if (legacy === "light" || legacy === "dark") return legacy;
  } catch {}
  return "system";
}

let fadeTimer: ReturnType<typeof setTimeout> | null = null;
function paint(pref: ThemePref, theme: Theme) {
  const root = document.documentElement;
  root.classList.add("theme-fade");
  root.dataset.theme = theme;
  root.dataset.themePref = pref;
  if (fadeTimer) clearTimeout(fadeTimer);
  // globals.css fades colours over 200ms; drop the class just after.
  fadeTimer = setTimeout(() => root.classList.remove("theme-fade"), 220);
}

export function applyThemePref(pref: ThemePref) {
  const theme = resolveTheme(pref);
  paint(pref, theme);
  try {
    localStorage.setItem(PREF_KEY, pref);
    localStorage.setItem(LEGACY_KEY, theme);
  } catch {}
  window.dispatchEvent(
    new CustomEvent(EVENT, { detail: { pref, theme } }),
  );
}
/** Back-compat: explicit light/dark choice. */
export function applyTheme(t: Theme) {
  applyThemePref(t);
}

const OPTIONS: { pref: ThemePref; label: string; icon: typeof SunIcon }[] = [
  { pref: "light", label: "Light", icon: SunIcon },
  { pref: "dark", label: "Dark", icon: MoonIcon },
  { pref: "system", label: "System", icon: PhoneIcon },
];

export default function ThemeToggle({
  compact = false,
}: {
  compact?: boolean;
}) {
  const [pref, setPref] = useState<ThemePref>("system");
  const [theme, setTheme] = useState<Theme>("dark");
  const prefRef = useRef<ThemePref>("system");

  useEffect(() => {
    const sync = (p: ThemePref, t: Theme) => {
      prefRef.current = p;
      setPref(p);
      setTheme(t);
    };
    const initial = currentPref();
    sync(initial, currentTheme());

    const onEvent = (e: Event) => {
      const detail = (e as CustomEvent).detail as
        | { pref: ThemePref; theme: Theme }
        | Theme
        | undefined;
      if (!detail) return;
      if (typeof detail === "string") sync(detail, detail);
      else sync(detail.pref, detail.theme);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key !== PREF_KEY && e.key !== LEGACY_KEY) return;
      const p = currentPref();
      const t = resolveTheme(p);
      paint(p, t);
      sync(p, t);
    };
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onSystem = () => {
      if (prefRef.current !== "system") return;
      const t = systemTheme();
      paint("system", t);
      try {
        localStorage.setItem(LEGACY_KEY, t);
      } catch {}
      sync("system", t);
      window.dispatchEvent(
        new CustomEvent(EVENT, { detail: { pref: "system", theme: t } }),
      );
    };
    window.addEventListener(EVENT, onEvent);
    window.addEventListener("storage", onStorage);
    mq.addEventListener("change", onSystem);
    return () => {
      window.removeEventListener(EVENT, onEvent);
      window.removeEventListener("storage", onStorage);
      mq.removeEventListener("change", onSystem);
    };
  }, []);

  const choose = (p: ThemePref) => {
    prefRef.current = p;
    setPref(p);
    setTheme(resolveTheme(p));
    applyThemePref(p);
  };

  if (compact) {
    const idx = OPTIONS.findIndex((o) => o.pref === pref);
    const current = OPTIONS[idx] ?? OPTIONS[2];
    const next = OPTIONS[(idx + 1) % OPTIONS.length];
    const Icon = current.icon;
    return (
      <button
        type="button"
        className="icon-btn"
        aria-label={`Appearance: ${current.label}. Switch to ${next.label}`}
        title={`Appearance: ${current.label}`}
        onClick={() => choose(next.pref)}
      >
        <Icon className="h-5 w-5" />
      </button>
    );
  }

  return (
    <div className="min-w-0 rounded-lg border border-line bg-surface p-3">
      <p className="flex min-w-0 items-baseline justify-between gap-2 px-0.5">
        <span className="truncate text-sm font-semibold text-cream">
          Appearance
        </span>
        <span className="shrink-0 truncate text-xs text-muted">
          {pref === "system"
            ? `System · ${theme === "light" ? "Light" : "Dark"}`
            : theme === "light"
              ? "Light"
              : "Dark"}
        </span>
      </p>
      <div
        role="group"
        aria-label="Appearance"
        className="mt-2.5 grid min-w-0 grid-cols-3 gap-2"
      >
        {OPTIONS.map(({ pref: p, label, icon: Icon }) => {
          const selected = pref === p;
          return (
            <button
              key={p}
              type="button"
              aria-pressed={selected}
              aria-label={`${label} appearance`}
              onClick={() => choose(p)}
              className={`flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-1 py-2 text-xs transition duration-150 active:scale-[.98] ${
                selected
                  ? "border-accent bg-inverse font-bold text-on-inverse"
                  : "border-line bg-raised font-semibold text-muted hover:border-accent/60 hover:text-cream"
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="max-w-full truncate">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
