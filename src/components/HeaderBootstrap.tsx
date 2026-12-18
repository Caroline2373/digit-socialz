"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { fetchWithTimeout } from "./fetchWithTimeout";

/**
 * Shared header state (Phase 1): ONE /api/bootstrap fetch feeds the
 * header, drawer, bottom nav and support launcher. Previously each
 * fired its own auth/wallet/support requests, and the full support
 * ticket list was re-fetched on every navigation just for a badge.
 *
 * Refresh policy (no per-navigation fetch):
 *  - once on mount;
 *  - while signed out, re-check on navigation so the chrome picks
 *    up the session right after the login redirect;
 *  - once signed in, re-check at most every 60s (on navigation or
 *    when the tab becomes visible again) so the unread badge and
 *    balance stay reasonably fresh without hammering the API;
 *  - refresh() for explicit moments (e.g. after reading support).
 * Concurrent calls are deduped onto a single in-flight request.
 */
export interface HeaderState {
  /** false until the first bootstrap answer lands. */
  loaded: boolean;
  email: string | null;
  name: string | null;
  balanceNgn: number | null;
  supportUnread: number;
  refresh: () => void;
}

const HeaderContext = createContext<HeaderState>({
  loaded: false,
  email: null,
  name: null,
  balanceNgn: null,
  supportUnread: 0,
  refresh: () => {},
});

export const useHeaderState = () => useContext(HeaderContext);

const REFRESH_AFTER_MS = 60_000;

export default function HeaderBootstrap({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [state, setState] = useState<Omit<HeaderState, "refresh">>({
    loaded: false,
    email: null,
    name: null,
    balanceNgn: null,
    supportUnread: 0,
  });
  const inFlight = useRef<Promise<void> | null>(null);
  const lastFetchAt = useRef(0);
  const emailRef = useRef<string | null>(null);

  const load = useCallback((): Promise<void> => {
    if (inFlight.current) return inFlight.current;
    lastFetchAt.current = Date.now();
    inFlight.current = fetchWithTimeout("/api/bootstrap", { cache: "no-store" }, 10_000)
      .then((r) => r.json())
      .then((j) => {
        emailRef.current = j?.user?.email ?? null;
        setState({
          loaded: true,
          email: emailRef.current,
          name: j?.user?.name ?? null,
          balanceNgn: typeof j?.balanceNgn === "number" ? j.balanceNgn : null,
          supportUnread:
            typeof j?.supportUnread === "number" ? j.supportUnread : 0,
        });
      })
      .catch(() => {
        setState((s) => ({ ...s, loaded: true }));
      })
      .finally(() => {
        inFlight.current = null;
      });
    return inFlight.current;
  }, []);

  const refresh = useCallback(() => {
    void load();
  }, [load]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!emailRef.current) {
      // Signed out (or not known yet): the login redirect lands on a
      // new pathname with a fresh session — pick it up. The mount
      // fetch above already covers the first pathname.
      if (lastFetchAt.current && Date.now() - lastFetchAt.current > 1_000)
        void load();
      return;
    }
    if (Date.now() - lastFetchAt.current >= REFRESH_AFTER_MS) void load();
  }, [pathname, load]);

  useEffect(() => {
    const onVisible = () => {
      if (
        !document.hidden &&
        emailRef.current &&
        Date.now() - lastFetchAt.current >= REFRESH_AFTER_MS
      )
        void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  return (
    <HeaderContext.Provider value={{ ...state, refresh }}>
      {children}
    </HeaderContext.Provider>
  );
}
