import type { Metadata } from "next";

/** Reset-password page is a client component, so its metadata lives here. */
export const metadata: Metadata = {
  title: "Reset Password",
  description: "Choose a new password for your Digit Socialz account.",
  robots: { index: false, follow: false },
};

export default function ResetPasswordLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
