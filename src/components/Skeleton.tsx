/**
 * Skeleton placeholder primitives for route loading.tsx files.
 * Styling (raised-surface opacity pulse only, reduced-motion off)
 * lives in the .skeleton class in globals.css.
 *
 * Usage: wrap a loading screen in <SkeletonRegion label="Loading shop">
 * so assistive tech announces one busy status instead of reading out
 * every decorative block; individual blocks are aria-hidden.
 */
export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`skeleton ${className}`} />;
}

export function SkeletonRegion({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={label}
      className={`skeleton-enter ${className}`}
    >
      <span className="sr-only">{label}…</span>
      {children}
    </div>
  );
}

export default Skeleton;
