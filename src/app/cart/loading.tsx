import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Mirrors cart/page.tsx: max-w-3xl pt-8, item rows, summary panel. */
export default function CartLoading() {
  return (
    <SkeletonRegion label="Loading your bag" className="mx-auto max-w-3xl pt-8">
      <Skeleton className="h-9 w-44" />
      <div className="mt-6 space-y-3">
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="card rounded-[16px] border-[#2A2320] [background:#161211] shadow-none flex items-center gap-4 p-4 sm:p-5">
            <Skeleton className="h-12 w-12 shrink-0 rounded-[12px]" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-3/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
            <Skeleton className="h-6 w-20 shrink-0" />
          </div>
        ))}
      </div>
      <Skeleton className="mt-6 h-44 rounded-[16px]" />
    </SkeletonRegion>
  );
}
