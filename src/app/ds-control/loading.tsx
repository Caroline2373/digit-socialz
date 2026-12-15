import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Mirrors admin/page.tsx: py-10 heading, stat cards, product table rows. */
export default function AdminLoading() {
  return (
    <SkeletonRegion label="Loading admin" className="py-10">
      <Skeleton className="h-9 w-56" />
      <Skeleton className="mt-2 h-4 w-80 max-w-full" />
      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card space-y-2 p-4 sm:p-5">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-8 w-24" />
          </div>
        ))}
      </div>
      <div className="card mt-6 space-y-3 p-4 sm:p-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4">
            <Skeleton className="h-10 w-10 shrink-0 rounded-lg" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="hidden h-4 w-24 sm:block" />
            <Skeleton className="h-4 w-20 shrink-0" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
