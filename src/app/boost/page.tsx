import { pageMetadata } from "@/lib/page-metadata";
import BoostClient from "@/components/BoostClient";
import { requireSection } from "@/lib/sections";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata({
  title: "Boost",
  description: "Grow your social accounts with Digit Socialz Boost.",
  path: "/boost",
  index: false,
});
export default async function BoostPage() {
  await requireSection("boost");
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="page-title">Boost</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Public link only — never your password.
      </p>
      <BoostClient />
    </main>
  );
}
