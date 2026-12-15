import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Mirrors product/[slug]/page.tsx: breadcrumb, then lg two-column detail. */
export default function ProductLoading() {
  return (
    <SkeletonRegion label="Loading product" className="pt-5 sm:pt-7">
      <Skeleton className="h-4 w-56 max-w-full" />
      <div className="mt-4 grid gap-5 lg:grid-cols-2 lg:gap-8">
        <div className="card space-y-4 p-5 sm:p-6">
          <Skeleton className="h-14 w-14 rounded-lg" />
          <Skeleton className="h-9 w-4/5" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
          <div className="grid grid-cols-3 gap-2.5 pt-2">
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-16 rounded-lg" />
            <Skeleton className="h-16 rounded-lg" />
          </div>
        </div>
        <div className="card h-fit space-y-4 p-5 sm:p-6">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-10 w-40" />
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-12 w-full rounded-lg" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </div>
    </SkeletonRegion>
  );
}
