import type { Metadata } from "next";
import { pageMetadata } from "@/lib/page-metadata";
import Link from "next/link";
import LegalPage, { LegalList, LegalSection } from "@/components/LegalPage";
import { WHATSAPP_DISPLAY, whatsappLink } from "@/lib/data";

export const metadata: Metadata = pageMetadata({
  title: "Terms of Service",
  description:
    "The terms that apply when you buy premium digital accounts from Digit Socialz: accounts, Paystack payment, instant email delivery, warranty and fair use.",
  path: "/terms",
});

export default function TermsPage() {
  return (
    <LegalPage
      eyebrow="Legal"
      title="Terms of service"
      intro="These terms apply whenever you create an account or buy from Digit Socialz. By registering or placing an order, you agree to them — please read them before you pay."
    >
      <LegalSection heading="What Digit Socialz sells">
        <p>
          Digit Socialz sells digital products — premium account access for AI
          tools, video editing, design and streaming services — at prices shown
          in naira (₦). Each product page states exactly what you
          receive before you pay: for example, activation on your own email,
          your own profile, or login details, together with the plan duration
          and warranty period. Please check that description carefully, because
          products differ.
        </p>
        <p>
          Digit Socialz is an independent retailer. We are not affiliated with,
          endorsed by or sponsored by the companies behind the products we sell,
          and all product names and brands belong to their respective owners.
        </p>
      </LegalSection>

      <LegalSection heading="Your account">
        <LegalList
          items={[
            "Browsing products, prices and checkout are for registered members. Registration is free and requires a valid email address you can access — your deliveries are sent to that email.",
            "Keep your password private and use a strong, unique one. You are responsible for activity under your account, including orders placed from it.",
            "Give accurate information at registration and checkout. If your email address is wrong, delivery will go to the wrong inbox.",
            "Tell us promptly on WhatsApp if you believe someone else has accessed your account.",
          ]}
        />
      </LegalSection>

      <LegalSection heading="Prices, payment and orders">
        <LegalList
          items={[
            "Prices are shown in naira and may change at any time; the price that applies is the one shown when you complete checkout.",
            "Payment is taken securely by Paystack, by card or bank transfer. We never see or store your card details.",
            "An order is confirmed once Paystack confirms your payment. If payment fails or is reversed, the order will not be delivered, and delivered access may be withdrawn.",
            "Stock is limited. If an item sells out before your payment is confirmed, we will offer a replacement, an alternative or a refund — see our refund and warranty policy.",
          ]}
        />
      </LegalSection>

      <LegalSection heading="Delivery">
        <p>
          Delivery is automatic. The moment your payment is confirmed, your
          account details are sent to your account email address and shown on
          your order page, and they remain available in My purchases. Delivery
          is by email and order page only — we do not deliver through WhatsApp,
          which is for support. If you do not see the email, check your spam or
          promotions folder, then re-open the delivery from My purchases or the{" "}
          <Link href="/track">Track Order page</Link> using your order ID and
          email.
        </p>
      </LegalSection>

      <LegalSection heading="Using your delivered account">
        <LegalList
          items={[
            "Follow any instructions delivered with your product. Some products are personal activations on your own email; others are shared or profile-based access.",
            "For shared or profile-based products, do not change the password, email or security settings, and do not remove other profiles. Doing so can lock everyone out and voids the warranty for that order.",
            "Do not share, resell or publicly post delivered login details. Access is for you, for the plan duration you bought.",
            "Use the underlying service lawfully and in line with that service&rsquo;s own terms. We are not responsible for content you create, upload or lose within a third-party service.",
            "Plan durations run from delivery. When your plan expires, access ends unless you buy again.",
          ]}
        />
      </LegalSection>

      <LegalSection heading="Warranty, replacements and refunds">
        <p>
          Every product includes a replacement warranty for the period shown on
          its product page. If your account stops working within that period
          through no fault of yours, message our WhatsApp support (
          {WHATSAPP_DISPLAY}) with your order ID and we will replace it free. If
          we cannot replace it, a refund may apply. Full conditions are in our{" "}
          <Link href="/refund-policy">refund and warranty policy</Link>, which
          forms part of these terms.
        </p>
      </LegalSection>

      <LegalSection heading="Availability and changes">
        <p>
          We work to keep the store available around the clock, but we do not
          guarantee uninterrupted access to the site or to any third-party
          service. Product features are controlled by the underlying providers
          and may change during your plan; such changes are outside our control.
          We may update these terms, product descriptions and prices from time
          to time — the version on this page when you order is the one that
          applies to that order.
        </p>
      </LegalSection>

      <LegalSection heading="Liability">
        <p>
          Nothing in these terms limits liability that cannot be limited under
          applicable law. Subject to that, Digit Socialz&rsquo;s total liability
          for any order is limited to the amount you paid for that order, and we
          are not liable for indirect losses such as lost profits, lost content
          or downtime of a third-party service.
        </p>
      </LegalSection>

      <LegalSection heading="Governing law and contact">
        <p>
          These terms are governed by applicable law. If anything is
          unclear, or something goes wrong with an
          order, contact us first on{" "}
          <a
            href={whatsappLink(
              "Hi Digit Socialz! I have a question about the terms.",
            )}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp ({WHATSAPP_DISPLAY})
          </a>{" "}
          with your order ID — most issues are resolved with a free replacement.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
