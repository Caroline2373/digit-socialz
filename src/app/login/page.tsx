import { redirect } from "next/navigation";
import AuthForm from "@/components/AuthForm";
import { getCurrentCustomer, hasRefreshCookie, isDemoAuth, safeNextPath } from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Log in — Digit Socialz" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeNextPath((await searchParams).next);
  const customer = await getCurrentCustomer();
  if (customer) redirect(next);
  // Access cookie expired but refresh cookie remains: silently renew
  // the session instead of asking for the password again.
  if (await hasRefreshCookie())
    redirect(`/api/auth/refresh?next=${encodeURIComponent(next)}`);

  return (
    <div className="mx-auto max-w-md py-10 sm:py-14">
      <AuthForm mode="login" next={next} demo={isDemoAuth()} />
    </div>
  );
}
