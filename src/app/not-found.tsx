import Link from "next/link";
import { PackageIcon } from "@/components/icons";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-24 text-center">
      <span className="mx-auto grid h-16 w-16 place-items-center rounded-full border border-accent/25 bg-accent/10 text-accent">
        <PackageIcon className="h-7 w-7" />
      </span>
      <p className="eyebrow mt-6">404</p>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-cream">
        Page not found
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        That page or product doesn&apos;t exist, or it may have been removed
        from the store.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-2.5">
        <Link href="/shop" className="btn-primary px-6 py-3">
          Browse products
        </Link>
        <Link href="/" className="btn-ghost px-6 py-3">
          Go home
        </Link>
      </div>
    </div>
  );
}
