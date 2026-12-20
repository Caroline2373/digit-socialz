"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CheckIcon, XIcon } from "./icons";
import { motionAllowed } from "./motion";

/**
 * Toast system: slides in from the top (transform + opacity only,
 * one-shot), auto-dismisses, max 3 stacked. Solid surface, no blur.
 * Lives in the root layout so a toast fired just before a client
 * navigation (e.g. auth success) survives the route change.
 * Reduced-motion / low-end: appears instantly (CSS gate), still
 * auto-dismisses. Errors use role="alert", success role="status".
 */
export type ToastKind = "success" | "error";
interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  leaving: boolean;
}
interface ToastCtx {
  toast: (kind: ToastKind, message: string) => void;
  success: (message: string) => void;
  error: (message: string) => void;
}
const Ctx = createContext<ToastCtx | null>(null);

export function useToast(): ToastCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useToast must be used inside ToastProvider");
  return ctx;
}

const VISIBLE_MS = 2800;
const LEAVE_MS = 200;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>[]>()); 

  const dismiss = useCallback((id: number) => {
    setItems((prev) =>
      prev.map((t) => (t.id === id ? { ...t, leaving: true } : t)),
    );
    const leave = setTimeout(
      () => setItems((prev) => prev.filter((t) => t.id !== id)),
      motionAllowed() ? LEAVE_MS : 0,
    );
    const list = timers.current.get(id) ?? [];
    list.push(leave);
    timers.current.set(id, list);
  }, []);

  const toast = useCallback(
    (kind: ToastKind, message: string) => {
      const id = nextId.current++;
      setItems((prev) => [...prev.filter((t) => t.message !== message).slice(-1), { id, kind, message, leaving: false }]);
      const auto = setTimeout(() => dismiss(id), VISIBLE_MS);
      timers.current.set(id, [auto]);
    },
    [dismiss],
  );

  useEffect(() => {
    const map = timers.current;
    return () => {
      map.forEach((list) => list.forEach(clearTimeout));
      map.clear();
    };
  }, []);

  const value: ToastCtx = {
    toast,
    success: (m) => toast("success", m),
    error: (m) => toast("error", m),
  };

  return (
    <Ctx.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-[calc(72px+env(safe-area-inset-bottom))] z-[90] flex flex-col items-center gap-2 px-3.5 md:bottom-6"
        aria-live="polite"
      >
        {items.map((t) => (
          <div
            key={t.id}
            role={t.kind === "error" ? "alert" : "status"}
            className={`toast-item pointer-events-auto flex w-full max-w-md items-start gap-2.5 rounded-xl border bg-raised px-4 py-3 shadow-pop ${
              t.leaving ? "toast-leaving" : ""
            } ${
              t.kind === "success"
                ? "border-success/40"
                : "border-error/40"
            }`}
          >
            <span
              aria-hidden="true"
              className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full ${
                t.kind === "success"
                  ? "bg-success/15 text-success"
                  : "bg-error/15 text-error"
              }`}
            >
              {t.kind === "success" ? (
                <CheckIcon className="h-3 w-3" />
              ) : (
                <XIcon className="h-3 w-3" />
              )}
            </span>
            <p className="min-w-0 flex-1 text-sm font-semibold leading-relaxed text-cream">
              {t.message}
            </p>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => dismiss(t.id)}
              className="-mr-1 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:text-cream"
            >
              <XIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
