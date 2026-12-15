import PageTransition from "@/components/PageTransition";

/**
 * Re-mounts on every navigation. PageTransition currently renders
 * children plain (no animation, no wrapper) — see its header for
 * the Chrome Android ghosting history before adding motion back.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
