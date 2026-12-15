import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Mirrors account/page.tsx: max-w-3xl, gradient hero panel, order rows. */
export default function AccountLoading() {
  return (
    <SkeletonRegion
      label="Loading your purchases"
      className="mx-auto max-w-3xl pt-6 sm:pt-8"
    >
      <Skeleton className="h-40 rounded-xl sm:h-44" />
      <Skeleton className="mt-8 h-7 w-48" />
      <div className="mt-4 space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="card flex items-center gap-4 p-4 sm:p-5">
            <Skeleton className="h-12 w-12 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
            <Skeleton className="h-6 w-20 shrink-0" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
