import type { Metadata } from "next";

/** Forgot-password page is a client component, so its metadata lives here. */
export const metadata: Metadata = {
  title: "Forgot Password",
  description:
    "Reset your Digit Socialz password. We will email you a secure link to choose a new password for your account.",
  robots: { index: false, follow: true },
};

export default function ForgotPasswordLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
