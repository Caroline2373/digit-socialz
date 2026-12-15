import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Mirrors account/page.tsx: compact profile, 3 stat tiles, wallet
 * hero, then purchase rows — same column and spacing, no shift. */
export default function AccountLoading() {
  return (
    <SkeletonRegion
      label="Loading your purchases"
      className="mx-auto max-w-3xl pt-6 sm:pt-8"
    >
      <div className="flex items-center gap-3.5">
        <Skeleton className="h-12 w-12 shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-4 w-40 max-w-full" />
          <Skeleton className="h-3 w-56 max-w-full" />
        </div>
        <Skeleton className="h-11 w-24 shrink-0 rounded-lg" />
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2.5 sm:gap-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="card space-y-2.5 p-3.5 sm:p-4">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-5 w-16 max-w-full" />
            <Skeleton className="h-3 w-14 max-w-full" />
          </div>
        ))}
      </div>
      <Skeleton className="mt-3 h-44 rounded-2xl" />
      <Skeleton className="mt-8 h-7 w-48" />
      <div className="mt-4 space-y-2.5">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="card flex items-center gap-3.5 p-4 sm:p-5">
            <Skeleton className="h-11 w-11 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
            <div className="shrink-0 space-y-2">
              <Skeleton className="ml-auto h-4 w-16" />
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
