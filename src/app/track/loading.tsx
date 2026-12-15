import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Mirrors track/page.tsx: max-w-2xl centred heading + lookup form card. */
export default function TrackLoading() {
  return (
    <SkeletonRegion
      label="Loading order tracking"
      className="mx-auto max-w-2xl py-10 sm:py-14"
    >
      <Skeleton className="mx-auto h-14 w-14 rounded-lg" />
      <Skeleton className="mx-auto mt-5 h-9 w-72 max-w-full" />
      <Skeleton className="mx-auto mt-3 h-4 w-96 max-w-full" />
      <div className="card mt-8 space-y-4 p-5 sm:p-6">
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="h-12 w-full rounded-lg" />
      </div>
    </SkeletonRegion>
  );
}
