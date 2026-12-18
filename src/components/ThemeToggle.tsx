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
  if (!calm) {
    root.classList.add("theme-fade");
    // Commit the transition rule before colours change so the
    // crossfade reliably runs instead of snapping.
    void root.offsetHeight;
  }
  root.dataset.theme = theme;
  root.dataset.themePref = pref;
  // Browser chrome follows the chosen theme, not the phone setting.
  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    .forEach((m) => { m.content = THEME_COLOR[theme]; });
  if (fadeTimer) clearTimeout(fadeTimer);
  // globals.css crossfades colours over 500ms; drop the class just
  // after (thumb spring runs a little longer on its own timing).
  fadeTimer = setTimeout(() => root.classList.remove("theme-fade"), 540);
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

const OPTIONS: {
  pref: ThemePref;
  label: string;
  icon: typeof SunIcon;
  /** Icon resting tilt while unselected; it springs upright + larger
      when chosen (sun swings in, moon settles, phone straightens). */
  restRotate: number;
}[] = [
  { pref: "light", label: "Light", icon: SunIcon, restRotate: -130 },
  { pref: "dark", label: "Dark", icon: MoonIcon, restRotate: 95 },
  { pref: "system", label: "System", icon: PhoneIcon, restRotate: -38 },
];

export default function ThemeToggle({
  compact = false,
}: {
  compact?: boolean;
}) {
  const [pref, setPref] = useState<ThemePref>("system");
  const [theme, setTheme] = useState<Theme>("dark");
  // Thumb/icon transitions arm only after first paint, so the pill
  // never slides in from the default position on mount.
  const [ready, setReady] = useState(false);
  const [pressing, setPressing] = useState(false);
  // Incremented on each switch to replay the expanding-ring burst.
  const [burst, setBurst] = useState(0);
  const prefRef = useRef<ThemePref>("system");

  useEffect(() => {
    const sync = (p: ThemePref, t: Theme) => {
      prefRef.current = p;
      setPref(p);
      setTheme(t);
    };
    const initial = currentPref();
    sync(initial, currentTheme());
    const raf = requestAnimationFrame(() =>
      requestAnimationFrame(() => setReady(true)),
    );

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
      cancelAnimationFrame(raf);
      window.removeEventListener(EVENT, onEvent);
      window.removeEventListener("storage", onStorage);
      mq.removeEventListener("change", onSystem);
    };
  }, []);

  const choose = (p: ThemePref) => {
    if (p !== prefRef.current) setBurst((b) => b + 1);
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
        className="icon-btn relative transition-transform duration-200 ease-out active:scale-90"
        aria-label={`Appearance: ${current.label}. Switch to ${next.label}`}
        title={`Appearance: ${current.label}`}
        onClick={() => choose(next.pref)}
      >
        {burst > 0 && (
          <span
            key={burst}
            aria-hidden="true"
            className="theme-burst pointer-events-none absolute inset-0 rounded-lg border-2 border-accent"
          />
        )}
        {/* key remounts the icon so the pop/rotate morph replays. */}
        <span key={current.pref} className="theme-icon-pop inline-flex">
          <Icon className="h-5 w-5" />
        </span>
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
          <span key={`${pref}-${theme}`} className="theme-label-in">
            {pref === "system"
              ? `System · ${theme === "light" ? "Light" : "Dark"}`
              : theme === "light"
                ? "Light"
                : "Dark"}
          </span>
        </span>
      </p>
      <div
        role="group"
        aria-label="Appearance"
        className="relative mt-2 grid min-w-0 grid-cols-3 rounded-full border border-line bg-raised p-1"
      >
        {/* Sliding thumb: transform only, one clean pill. Spring
            easing gives a gentle overshoot settle; pressing squashes
            it slightly and it springs back on release. */}
        <span
          aria-hidden="true"
          className="theme-thumb pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-full bg-accent shadow-card"
          style={{
            transform: `translateX(${idx * 100}%) scale(${pressing ? 0.88 : 1})`,
            transition: ready
              ? "transform 720ms cubic-bezier(.34,1.85,.5,1), background-color 500ms cubic-bezier(.22,1,.36,1), box-shadow 500ms cubic-bezier(.22,1,.36,1)"
              : "none",
          }}
        />
        {burst > 0 && (
          <span
            key={burst}
            aria-hidden="true"
            className="theme-burst pointer-events-none absolute inset-0 rounded-full border-2 border-accent"
          />
        )}
        {OPTIONS.map(({ pref: p, label, icon: Icon, restRotate }) => {
          const selected = pref === p;
          return (
            <button
              key={p}
              type="button"
              aria-pressed={selected}
              aria-label={`${label} appearance`}
              onClick={() => choose(p)}
              onPointerDown={() => setPressing(true)}
              onPointerUp={() => setPressing(false)}
              onPointerLeave={() => setPressing(false)}
              onPointerCancel={() => setPressing(false)}
              onBlur={() => setPressing(false)}
              className={`theme-option relative z-10 flex min-h-11 min-w-0 items-center justify-center gap-1.5 rounded-full px-1 text-[13px] active:scale-[.96] ${
                selected
                  ? "font-bold text-on-accent"
                  : "font-semibold text-muted hover:text-cream"
              }`}
              style={{
                transition: ready
                  ? "transform 260ms cubic-bezier(.34,1.85,.5,1), color 400ms ease"
                  : "none",
              }}
            >
              <span
                aria-hidden="true"
                className="theme-icon inline-flex shrink-0"
                style={{
                  transform: selected
                    ? "rotate(0deg) scale(1.38)"
                    : `rotate(${restRotate}deg) scale(.72)`,
                  opacity: selected ? 1 : 0.5,
                  transition: ready
                    ? "transform 650ms cubic-bezier(.34,1.85,.5,1), opacity 300ms ease"
                    : "none",
                }}
              >
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span
                className="max-w-full truncate"
                style={{
                  transform: selected ? "scale(1.13)" : "scale(.94)",
                  transition: ready
                    ? "transform 580ms cubic-bezier(.34,1.85,.5,1)"
                    : "none",
                }}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
