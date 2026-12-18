import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/** Standalone auth skeleton: centred card, no site chrome. */
export default function SignupLoading() {
  return (
    <SkeletonRegion
      label="Loading sign up"
      className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10"
    >
      <Skeleton className="mx-auto h-10 w-44 rounded-full" />
      <div className="mt-8 space-y-4 rounded-[20px] border border-line bg-surface p-6">
        <Skeleton className="h-7 w-44" />
        <Skeleton className="h-4 w-64 max-w-full" />
        <Skeleton className="h-2 w-full rounded-full" />
        <Skeleton className="h-12 rounded-[14px]" />
        <Skeleton className="h-12 rounded-[14px]" />
        <Skeleton className="h-12 rounded-[14px]" />
        <Skeleton className="h-12 rounded-full" />
        <Skeleton className="mx-auto h-4 w-52" />
      </div>
    </SkeletonRegion>
  );
}
