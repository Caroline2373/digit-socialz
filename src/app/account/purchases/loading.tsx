import { SkeletonRegion } from "@/components/Skeleton";
export default function Loading() {
  return <SkeletonRegion label="Loading your purchases" className="mx-auto max-w-3xl pt-8"><div className="skeleton h-9 w-48" /><div className="skeleton mt-6 h-40 rounded-2xl" /></SkeletonRegion>;
}
