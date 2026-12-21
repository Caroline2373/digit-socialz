export default function Loading() {
  return (<div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-8" aria-busy="true" aria-label="Loading store">
    <div className="card grid place-items-center gap-3 px-4 py-10">
      <div className="h-20 w-20 animate-pulse rounded-2xl bg-raised" />
      <div className="h-8 w-48 animate-pulse rounded bg-raised" />
      <div className="h-4 w-64 max-w-full animate-pulse rounded bg-raised" />
      <p className="text-sm text-muted">Loading store…</p>
    </div>
    <div className="mt-8 grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-3">
      {[0,1,2].map((i) => <div key={i} className="card grid gap-3 p-4"><div className="aspect-[4/3] animate-pulse rounded-lg bg-raised" /><div className="h-5 w-2/3 animate-pulse rounded bg-raised" /><div className="h-5 w-1/3 animate-pulse rounded bg-raised" /></div>)}
    </div></div>);
}
