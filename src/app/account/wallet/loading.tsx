import { Skeleton, SkeletonRegion } from "@/components/Skeleton";

/**
 * Wallet loading screen: balance panel, fund actions, transaction rows.
 * Sized to the account column (max-w-3xl) so it lines up with the rest
 * of the account area and does not shift when the balance arrives.
 */
export default function WalletLoading() {
  return (
    <SkeletonRegion
      label="Loading your wallet"
      className="mx-auto max-w-3xl pt-6 sm:pt-8"
    >
      <Skeleton className="h-9 w-44" />
      <Skeleton className="mt-5 h-44 rounded-xl" />
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Skeleton className="h-12 rounded-lg" />
        <Skeleton className="h-12 rounded-lg" />
      </div>
      <Skeleton className="mt-8 h-7 w-52" />
      <div className="mt-4 space-y-3">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="card flex items-center gap-4 p-4 sm:p-5">
            <Skeleton className="h-11 w-11 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-3 w-1/3" />
            </div>
            <Skeleton className="h-5 w-24 shrink-0" />
          </div>
        ))}
      </div>
    </SkeletonRegion>
  );
}
