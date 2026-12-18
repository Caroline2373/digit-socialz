import PageTransition from "@/components/PageTransition";

/**
 * Re-mounts on every navigation. PageTransition fades/rises the
 * main content (150ms, cleaned up) and skips wallet/auth — see
 * its header for the Chrome Android ghosting history.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
