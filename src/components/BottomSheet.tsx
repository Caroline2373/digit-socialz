"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { XIcon } from "./icons";
import { motionAllowed } from "./motion";

/**
 * Reusable bottom sheet: slides up (transform only, 280ms) over a
 * plain dim overlay — no blur, per the Chrome Android rules.
 * Portalled to <body> so a transformed page-transition ancestor
 * can never trap it. Closes via swipe-down on the handle/header,
 * overlay tap, close button or Escape; body scroll is locked
 * while open (previous overflow restored); focus moves to the
 * close button on open and back to the opener on close.
 * Reduced-motion / low-end: appears and leaves instantly.
 */
export default function BottomSheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const [entered, setEntered] = useState(false);
  const [dragY, setDragY] = useState(0);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const openerRef = useRef<Element | null>(null);
  const dragStart = useRef<{ y: number; id: number } | null>(null);
  const titleId = useId();

  const requestClose = useCallback(() => {
    if (!motionAllowed()) {
      onClose();
      return;
    }
    setEntered(false);
    setDragY(0);
    window.setTimeout(onClose, 240);
  }, [onClose]);

  useEffect(() => {
    if (!open) {
      setMounted(false);
      setEntered(false);
      setDragY(0);
      return;
    }
    openerRef.current = document.activeElement;
    setMounted(true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setEntered(true));
    });
    const focusTimer = window.setTimeout(
      () => closeBtnRef.current?.focus(),
      motionAllowed() ? 60 : 0,
    );
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
      window.clearTimeout(focusTimer);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      if (openerRef.current instanceof HTMLElement) openerRef.current.focus();
    };
  }, [open, requestClose]);

  if (!open || !mounted) return null;

  const onPointerDown = (e: ReactPointerEvent) => {
    dragStart.current = { y: e.clientY, id: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent) => {
    if (!dragStart.current || e.pointerId !== dragStart.current.id) return;
    setDragY(Math.max(0, e.clientY - dragStart.current.y));
  };
  const onPointerUp = (e: ReactPointerEvent) => {
    if (!dragStart.current || e.pointerId !== dragStart.current.id) return;
    const dy = e.clientY - dragStart.current.y;
    dragStart.current = null;
    if (dy > 80) requestClose();
    else setDragY(0);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[80] w-full max-w-full"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        aria-hidden="true"
        onClick={requestClose}
        className={`absolute inset-0 bg-overlay/70 transition-opacity duration-200 ${
          entered ? "opacity-100" : "opacity-0"
        }`}
      />
      <div
        className="sheet-panel absolute inset-x-0 bottom-0 mx-auto max-h-[88dvh] w-full min-w-0 max-w-full overflow-y-auto rounded-t-[20px] border-t border-line bg-raised px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-2 shadow-pop sm:max-w-lg"
        style={{
          transform: entered
            ? `translateY(${dragY}px)`
            : "translateY(100%)",
          transition: dragStart.current
            ? "none"
            : "transform 280ms ease-out",
        }}
      >
        <div
          className="touch-none select-none pb-1 pt-1"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          aria-hidden="true"
        >
          <span className="mx-auto block h-1.5 w-12 rounded-full bg-line" />
        </div>
        <div className="flex min-w-0 items-center justify-between gap-3">
          <h2
            id={titleId}
            className="min-w-0 truncate font-display text-lg font-bold tracking-tight text-cream"
          >
            {title}
          </h2>
          <button
            type="button"
            ref={closeBtnRef}
            aria-label={`Close ${title}`}
            onClick={requestClose}
            className="icon-btn"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-4 min-w-0">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
