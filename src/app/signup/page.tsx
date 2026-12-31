import { redirect } from "next/navigation";
import { pageMetadata } from "@/lib/page-metadata";
import AuthForm from "@/components/AuthForm";
import {
  getCurrentCustomer,
  isDemoAuth,
  safeNextPath,
} from "@/lib/customer-auth";
import { turnstileSiteKey } from "@/lib/turnstile";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata({
  title: "Register Free",
  description:
    "Create a free Digit Socialz account to view premium AI, editing, design and streaming accounts at naira prices, with delivery automatically after payment and replacement warranty.",
  path: "/signup",
  index: false,
});

export default async function SignupPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeNextPath((await searchParams).next);
  const customer = await getCurrentCustomer();
  if (customer) redirect(next);

  return (
    <AuthForm
      mode="signup"
      next={next}
      demo={isDemoAuth()}
      // Public key only; the secret never leaves the server. Passed
      // from the server so a runtime-configured key also reaches the
      // widget (the client additionally falls back to the build-time
      // NEXT_PUBLIC_ value).
      turnstileSiteKey={turnstileSiteKey() || undefined}
    />
  );
}
