import { redirect } from "next/navigation";
import { pageMetadata } from "@/lib/page-metadata";
import AuthForm from "@/components/AuthForm";
import {
  getCurrentCustomer,
  hasRefreshCookie,
  isDemoAuth,
  safeNextPath,
} from "@/lib/customer-auth";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata({
  title: "Log In",
  description:
    "Log in to Digit Socialz to browse premium accounts, see prices and stock, check out securely and re-open your delivered logins in My purchases.",
  path: "/login",
  index: false,
});

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const customer = await getCurrentCustomer();
  if (customer) redirect(next);
  // Access cookie expired but refresh cookie remains: silently renew
  // the session instead of asking for the password again.
  if (await hasRefreshCookie())
    redirect(`/api/auth/refresh?next=${encodeURIComponent(next)}`);

  return (
    <AuthForm
      mode="login"
      next={next}
      demo={isDemoAuth()}
      notice={
        params.reason === "signin"
          ? "Sign in to browse products — prices and checkout are for members."
          : undefined
      }
    />
  );
}
