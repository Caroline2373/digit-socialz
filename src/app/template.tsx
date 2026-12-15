import PageTransition from "@/components/PageTransition";

/**
 * Re-mounts on every navigation, replaying the entrance animation.
 * All the containing-block / auth-route reasoning lives in
 * PageTransition — read it before changing this.
 */
export default function Template({ children }: { children: React.ReactNode }) {
  return <PageTransition>{children}</PageTransition>;
}
