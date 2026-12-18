import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Mirrors contact/legal layout: eyebrow, title, intro, form card. */
export default function ContactLoading() {
  return (
    <SkeletonRegion label="Loading contact" className="mx-auto max-w-3xl pb-16 pt-8 sm:pt-10">
      <Skeleton className="h-4 w-24 rounded-full" />
      <Skeleton className="mt-3 h-10 w-72 max-w-full" />
      <Skeleton className="mt-4 h-4 w-full" />
      <Skeleton className="mt-2 h-4 w-4/5" />
      <div className="mt-8 space-y-4 rounded-[20px] border border-line bg-surface p-5 sm:p-6">
        <Skeleton className="h-5 w-48" />
        <Skeleton className="h-12 rounded-[14px]" />
        <Skeleton className="h-12 rounded-[14px]" />
        <Skeleton className="h-32 rounded-[14px]" />
        <Skeleton className="h-12 w-44 rounded-full" />
      </div>
    </SkeletonRegion>
  );
}
