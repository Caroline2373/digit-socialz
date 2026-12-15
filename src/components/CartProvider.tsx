"use client";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  ReactNode,
} from "react";

export interface CartLine {
  variantId: string;
  qty: number;
}
interface CartCtx {
  lines: CartLine[];
  count: number;
  add: (variantId: string) => void;
  setQty: (variantId: string, qty: number) => void;
  remove: (variantId: string) => void;
  clear: () => void;
}
const Ctx = createContext<CartCtx | null>(null);

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem("cart") || "[]");
      // Validate: a corrupted/legacy value must not crash the badge
      // count or checkout (NaN totals, missing variant ids).
      if (Array.isArray(parsed))
        setLines(
          parsed.filter(
            (l): l is CartLine =>
              l &&
              typeof l.variantId === "string" &&
              Number.isFinite(l.qty) &&
              l.qty > 0,
          ),
        );
    } catch {}
    setHydrated(true);
  }, []);
  useEffect(() => {
    // Never write before the stored cart has been read: the initial
    // empty state would otherwise overwrite it on mount.
    if (!hydrated) return;
    try {
      localStorage.setItem("cart", JSON.stringify(lines));
    } catch {}
  }, [lines, hydrated]);

  const value = useMemo<CartCtx>(
    () => ({
      lines,
      count: lines.reduce((s, l) => s + l.qty, 0),
      add: (variantId) =>
        setLines((ls) => {
          const ex = ls.find((l) => l.variantId === variantId);
          return ex
            ? ls.map((l) =>
                l.variantId === variantId ? { ...l, qty: l.qty + 1 } : l,
              )
            : [...ls, { variantId, qty: 1 }];
        }),
      setQty: (variantId, qty) =>
        setLines((ls) =>
          qty <= 0
            ? ls.filter((l) => l.variantId !== variantId)
            : ls.map((l) => (l.variantId === variantId ? { ...l, qty } : l)),
        ),
      remove: (variantId) =>
        setLines((ls) => ls.filter((l) => l.variantId !== variantId)),
      clear: () => setLines([]),
    }),
    [lines],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCart() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useCart must be used inside CartProvider");
  return ctx;
}
