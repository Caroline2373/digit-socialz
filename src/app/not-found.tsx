import Link from "next/link";
import { PackageIcon } from "@/components/icons";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-zinc-100 text-zinc-500">
        <PackageIcon className="h-7 w-7" />
      </span>
      <h1 className="mt-5 text-2xl font-bold tracking-tight text-zinc-950">Page not found</h1>
      <p className="mt-2 text-sm leading-relaxed text-zinc-500">
        That page or product doesn&apos;t exist, or it may have been removed from the store.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/shop" className="btn-accent px-6 py-3">Browse products</Link>
        <Link href="/" className="btn-ghost px-6 py-3">Go home</Link>
      </div>
    </div>
  );
}
