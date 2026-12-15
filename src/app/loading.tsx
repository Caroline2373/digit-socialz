/** Skeleton shown while server pages (catalog, account) load. */
export default function Loading() {
  return (
    <div className="animate-pulse py-12" aria-label="Loading">
      <div className="h-3 w-24 rounded bg-zinc-200" />
      <div className="mt-3 h-9 w-2/3 max-w-md rounded-lg bg-zinc-200" />
      <div className="mt-3 h-4 w-1/2 max-w-sm rounded bg-zinc-200" />
      <div className="mt-8 grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="card overflow-hidden">
            <div className="h-32 bg-zinc-100" />
            <div className="space-y-2.5 p-4">
              <div className="h-3 w-16 rounded bg-zinc-200" />
              <div className="h-4 w-3/4 rounded bg-zinc-200" />
              <div className="h-4 w-full rounded bg-zinc-100" />
              <div className="h-6 w-24 rounded bg-zinc-200" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
