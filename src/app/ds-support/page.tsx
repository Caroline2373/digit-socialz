import SupportDesk from "@/components/SupportDesk";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "Support desk",
  description: "Digit Socialz customer support desk.",
  robots: { index: false, follow: false },
};

/** Standalone support desk — no customer chrome (see SiteChrome). */
export default function SupportPage() {
  return <SupportDesk />;
}
