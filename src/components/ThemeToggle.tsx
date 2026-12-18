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
const THEME_COLOR: Record<Theme, string> = { dark: "#0b0908", light: "#faf6f0" };
function paint(pref: ThemePref, theme: Theme) {
  const root = document.documentElement;
  const calm =
    root.dataset.lowEnd === "1" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!calm) root.classList.add("theme-fade");
  root.dataset.theme = theme;
  root.dataset.themePref = pref;
  // Browser chrome follows the chosen theme, not the phone setting.
  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    .forEach((m) => { m.content = THEME_COLOR[theme]; });
  if (fadeTimer) clearTimeout(fadeTimer);
  // globals.css fades colours over 200ms; drop the class just after.
  fadeTimer = setTimeout(() => root.classList.remove("theme-fade"), 240);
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

  const idx = Math.max(0, OPTIONS.findIndex((o) => o.pref === pref));
  return (
    <div className="min-w-0">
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
        className="relative mt-2 grid min-w-0 grid-cols-3 rounded-full border border-line bg-raised p-1"
      >
        {/* Sliding thumb: transform only, one clean pill. */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-full bg-accent shadow-card transition-transform duration-200 ease-out"
          style={{ transform: `translateX(${idx * 100}%)` }}
        />
        {OPTIONS.map(({ pref: p, label, icon: Icon }) => {
          const selected = pref === p;
          return (
            <button
              key={p}
              type="button"
              aria-pressed={selected}
              aria-label={`${label} appearance`}
              onClick={() => choose(p)}
              className={`relative z-10 flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-full px-1 text-[13px] transition-colors duration-200 active:scale-[.98] ${
                selected
                  ? "font-bold text-on-accent"
                  : "font-semibold text-muted hover:text-cream"
              }`}
            >
              <Icon className="h-[18px] w-[18px] shrink-0" />
              <span className="max-w-full truncate">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
