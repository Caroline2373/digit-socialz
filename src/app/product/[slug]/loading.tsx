import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Mirrors product/[slug]/page.tsx: breadcrumb, then lg two-column detail. */
export default function ProductLoading() {
  return (
    <SkeletonRegion label="Loading product" className="pt-5 sm:pt-7">
      <Skeleton className="h-4 w-56 max-w-full" />
      <div className="mt-4 grid gap-5 lg:grid-cols-2 lg:gap-8">
        <div>
          <Skeleton className="aspect-[16/10] w-full rounded-[16px] sm:aspect-[4/3]" />
          <div className="mt-3 grid grid-cols-3 gap-2.5">
            <Skeleton className="h-16 rounded-[16px]" />
            <Skeleton className="h-16 rounded-[16px]" />
            <Skeleton className="h-16 rounded-[16px]" />
          </div>
        </div>
        <div className="card rounded-[16px] border-[#2A2320] [background:#161211] shadow-none h-fit space-y-4 p-5 sm:p-6">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-10 w-40" />
          <Skeleton className="h-12 w-full rounded-[12px]" />
          <Skeleton className="h-12 w-full rounded-[12px]" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </div>
    </SkeletonRegion>
  );
}
