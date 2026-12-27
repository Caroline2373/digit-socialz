"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import { fetchWithTimeout } from "./fetchWithTimeout";
import { DEFAULT_SECTIONS, type SectionVisibility } from "@/lib/sections-shared";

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
  avatarUrl: string | null;
  balanceNgn: number | null;
  supportUnread: number;
  /** SMM/Boost customer switch — entry points render only when true. */
  boostEnabled: boolean;
  smsEnabled: boolean;
  /** Admin section visibility — hidden sections render no entry points. */
  sections: SectionVisibility;
  /** Server cookie hint (ds_user presence only, never trusted for
   *  auth): lets SSR render guest portfolio chrome with no app
   *  bottom nav in guest HTML, while signed-in phones keep the
   *  app shell from first paint. Bootstrap corrects it. */
  authHint: boolean;
  refresh: () => void;
}

const HeaderContext = createContext<HeaderState>({
  loaded: false,
  email: null,
  name: null,
  avatarUrl: null,
  balanceNgn: null,
  supportUnread: 0,
  boostEnabled: false,
  smsEnabled: false,
  sections: DEFAULT_SECTIONS,
  authHint: false,
  refresh: () => {},
});

export const useHeaderState = () => useContext(HeaderContext);

const REFRESH_AFTER_MS = 60_000;

export default function HeaderBootstrap({
  children,
  authHint = false,
  initialSections,
}: {
  children: React.ReactNode;
  authHint?: boolean;
  initialSections?: SectionVisibility;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [state, setState] = useState<Omit<HeaderState, "refresh" | "authHint">>({
    loaded: false,
    email: null,
    name: null,
    avatarUrl: null,
    balanceNgn: null,
    supportUnread: 0,
    boostEnabled: false,
  smsEnabled: false,
    sections: initialSections ?? DEFAULT_SECTIONS,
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
          avatarUrl: j?.user?.avatarUrl ?? null,
          balanceNgn: typeof j?.balanceNgn === "number" ? j.balanceNgn : null,
          supportUnread:
            typeof j?.supportUnread === "number" ? j.supportUnread : 0,
          boostEnabled: j?.boostEnabled === true,
          smsEnabled: j?.smsEnabled === true,
          sections: j?.sections ? { ...DEFAULT_SECTIONS, ...j.sections } : (initialSections ?? DEFAULT_SECTIONS),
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

  /* Batch 4 (audit 24): warm only Shop + Wallet during idle time
     (was 7-8 routes on metered data). Skipped entirely on
     Save-Data / 2G; other routes load on tap (router cache then
     keeps repeat taps instant). Guests skip. */
  const warmedRef = useRef(false);
  useEffect(() => {
    if (!state.email || warmedRef.current) return;
    warmedRef.current = true;
    const conn = (navigator as any).connection as
      | { saveData?: boolean; effectiveType?: string }
      | undefined;
    if (
      conn?.saveData ||
      conn?.effectiveType === "slow-2g" ||
      conn?.effectiveType === "2g"
    )
      return;
    const routes = ["/shop", "/account/wallet"];
    let i = 0; let timer = 0; let idle = 0;
    const step = () => {
      if (i >= routes.length) return;
      router.prefetch(routes[i++]);
      timer = window.setTimeout(step, 900);
    };
    const ric = (window as any).requestIdleCallback as
      | ((cb: () => void, opts?: { timeout: number }) => number) | undefined;
    if (ric) idle = ric(step, { timeout: 4000 });
    else timer = window.setTimeout(step, 2500);
    return () => {
      window.clearTimeout(timer);
      (window as any).cancelIdleCallback?.(idle);
    };
  }, [state.email, state.boostEnabled, router]);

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
    <HeaderContext.Provider value={{ ...state, authHint, refresh }}>
      {children}
    </HeaderContext.Provider>
  );
}
