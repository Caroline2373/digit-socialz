import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Order detail: status hero panel, delivered-items rows, actions. */
export default function OrderLoading() {
  return (
    <SkeletonRegion
      label="Loading your order"
      className="mx-auto max-w-3xl pt-6 sm:pt-8"
    >
      <Skeleton className="h-36 rounded-xl" />
      <Skeleton className="mt-8 h-7 w-48" />
      <div className="mt-4 space-y-3">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="card space-y-3 p-4 sm:p-5">
            <Skeleton className="h-5 w-2/5" />
            <Skeleton className="h-12 w-full rounded-lg" />
            <Skeleton className="h-12 w-full rounded-lg" />
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Skeleton className="h-12 w-40 rounded-lg" />
        <Skeleton className="h-12 w-40 rounded-lg" />
      </div>
    </SkeletonRegion>
  );
}
