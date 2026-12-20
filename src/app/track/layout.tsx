import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";

/** Track page is a client component, so its metadata lives here. */
export const metadata: Metadata = pageMetadata({
  title: "Track Your Order",
  description:
    "Re-open your Digit Socialz delivery with your order ID and email address. Account details are delivered to your email and order page automatically after payment.",
  path: "/track",
});

export default function TrackLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
