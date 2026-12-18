import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Mirrors services page: eyebrow, title, balance line, tabs, card. */
export default function ServicesLoading() {
  return (
    <SkeletonRegion label="Loading services" className="mx-auto max-w-3xl pb-16 pt-6 sm:pt-8">
      <Skeleton className="h-4 w-24 rounded-full" />
      <Skeleton className="mt-2 h-9 w-56 max-w-full" />
      <Skeleton className="mt-3 h-4 w-80 max-w-full" />
      <div className="mt-5 flex gap-2">
        <Skeleton className="h-11 w-24 rounded-full" />
        <Skeleton className="h-11 w-24 rounded-full" />
      </div>
      <div className="mt-4 space-y-4 rounded-[20px] border border-line bg-surface p-5 sm:p-6">
        <Skeleton className="h-4 w-64 max-w-full" />
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-11 w-24 rounded-full" />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-20 rounded-[14px]" />
          ))}
        </div>
        <Skeleton className="h-12 rounded-full" />
      </div>
    </SkeletonRegion>
  );
}
