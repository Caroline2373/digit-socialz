import { pageMetadata } from "@/lib/page-metadata";
import BoostClient from "@/components/BoostClient";
export const dynamic = "force-dynamic";
export const metadata = pageMetadata({
  title: "Boost",
  description: "Grow your social accounts with Digit Socialz Boost.",
  path: "/boost",
  index: false,
});
export default function BoostPage() {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
      <p className="eyebrow">Social growth</p><h1 className="page-title mt-2">Boost</h1>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        Followers, likes, views and subscribers, paid from your wallet.
        Public link only — never your password.
      </p>
      <BoostClient />
    </main>
  );
}
