import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import LegalPage, { LegalList, LegalSection } from "@/components/LegalPage";
import { TELEGRAM_SUPPORT_DISPLAY, telegramSupportLink } from "@/lib/data";

export const metadata: Metadata = pageMetadata({
  title: "About",
  description:
    "Digit Socialz sells premium AI, editing, design and streaming accounts at naira prices, with delivery to your email automatically after payment and a replacement warranty.",
  path: "/about",
});

export default function AboutPage() {
  return (
    <LegalPage
      title="About Digit Socialz"
      intro="Digit Socialz is a shop for the subscriptions people actually use — AI assistants, video-editing and design software, and streaming. Everything is priced in naira, paid through Paystack, and handed over automatically the moment payment is confirmed."
    >
      <LegalSection heading="What we sell">
        <p>
          Our catalogue covers the tools people ask for most, organised into
          categories such as AI Tools, Editing, Design and Streaming — including
          products like CapCut Pro and other premium subscriptions. Each product
          offers a choice of plan durations, and every product page states
          exactly what you get before you pay: whether it is activation on your
          own email, your own profile or login details, how long it lasts, and
          how long the replacement warranty runs.
        </p>
        <p>
          Products, prices and stock are managed live by our team, so what you
          see in the shop is what is available. If something is out of stock, it
          is marked as such rather than sold anyway.
        </p>
      </LegalSection>

      <LegalSection heading="How it works">
        <LegalList
          items={[
            <>
              <strong>Register free.</strong> Create an account with your email
              address. It keeps every purchase and delivered login in one place.
            </>,
            <>
              <strong>Pick a plan and pay.</strong> Choose your product and
              duration, then pay securely by card or bank transfer through
              Paystack. We never see or store your card details.
            </>,
            <>
              <strong>Automatic delivery.</strong> After payment is
              confirmed, your account details are delivered to your email
              address and your order page, ready to copy — and they stay
              available in My purchases whenever you need them again.
            </>,
          ]}
        />
        <p>
          Delivery is by email and order page only. Support tickets on the site
          are our main support channel (Telegram chat is also available), and neither is
          a delivery channel, so your credentials never sit in a
          chat thread.
        </p>
      </LegalSection>

      <LegalSection heading="Why you need to sign in">
        <p>
          Browsing products, prices and checkout are for registered members.
          That is deliberate: your account ties each order to your email, so
          deliveries, warranty claims and re-opening a past purchase all work
          without you having to keep screenshots or chat receipts. Registration is free.
        </p>
      </LegalSection>

      <LegalSection heading="Warranty and support">
        <p>
          Every product includes a replacement warranty for the period shown on
          its page. If your account stops working within that period through no
          fault of yours, message us on{" "}
          <a
            href={telegramSupportLink(
              "Hi Digit Socialz! I need help with my account.",
            )}
            target="_blank"
            rel="noreferrer"
          >
            Telegram ({TELEGRAM_SUPPORT_DISPLAY})
          </a>{" "}
          with your order ID and we will replace it free. The full conditions
          are in our{" "}
          <Link href="/refund-policy">refund and warranty policy</Link>.
        </p>
      </LegalSection>

      <LegalSection heading="A note on brands">
        <p>
          Digit Socialz is an independent retailer. We are not affiliated with,
          endorsed by or sponsored by the companies behind the products we sell,
          and all product names and brands belong to their respective owners.
          What we promise is what is written on each product page: the access
          described, delivered automatically after payment, backed by our replacement warranty.
        </p>
        <p>
          Ready to look around? <Link href="/signup">Register free</Link> or{" "}
          <Link href="/login">log in</Link> to see live products, prices and
          stock.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
