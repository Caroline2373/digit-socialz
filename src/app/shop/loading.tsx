import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Mirrors shop/page.tsx: pt-8 heading, filter bar, 2-col (lg:4) grid. */
export default function ShopLoading() {
  return (
    <SkeletonRegion label="Loading products" className="pt-8">
      <Skeleton className="h-9 w-72 max-w-full" />
      <Skeleton className="mt-3 h-4 w-96 max-w-full" />
      <Skeleton className="mt-5 h-12 rounded-[12px]" />
      <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="card rounded-[16px] border-[#2A2320] [background:#161211] shadow-none space-y-3 p-3">
            <Skeleton className="aspect-[16/10] w-full rounded-[12px]" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-3/5" />
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-11 w-full rounded-[12px]" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
