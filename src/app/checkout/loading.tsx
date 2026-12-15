import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Mirrors checkout/page.tsx: max-w-4xl pt-8, form + summary columns. */
export default function CheckoutLoading() {
  return (
    <SkeletonRegion label="Loading checkout" className="mx-auto max-w-4xl pt-8">
      <Skeleton className="h-9 w-44" />
      <div className="mt-6 grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="card rounded-[20px] border-line bg-surface shadow-none space-y-4 p-5 sm:p-6">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-12 w-full rounded-[14px]" />
          <Skeleton className="h-12 w-full rounded-[14px]" />
          <Skeleton className="h-12 w-full rounded-[14px]" />
          <Skeleton className="h-12 w-full rounded-[14px]" />
        </div>
        <div className="card rounded-[20px] border-line bg-surface shadow-none h-fit space-y-3 p-5 sm:p-6">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-8 w-1/2" />
          <Skeleton className="h-12 w-full rounded-[14px]" />
        </div>
      </div>
    </SkeletonRegion>
  );
}
