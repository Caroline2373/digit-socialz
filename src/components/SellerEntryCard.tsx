import Link from "next/link";
import type { SellerStore } from "@/lib/seller-stores";
import { ArrowRightIcon, BagIcon } from "./icons";

/**
 * Become a seller / My store entry card.
 * Shown on BOTH the account dashboard and the profile page (users look
 * for it in either place), plus drawer/More links. Status-aware.
 */
export default function SellerEntryCard({
  store,
  id = "seller-entry-title",
}: {
  store: SellerStore | null;
  id?: string;
}) {
  const title = store ? "My store" : "Become a seller";
  const badge = !store
    ? "Free to apply"
    : store.status === "pending"
      ? "Pending approval"
      : store.status === "active"
        ? "Approved · Open"
        : store.status === "rejected"
          ? "Needs changes"
          : "Suspended";
  const body = !store
    ? "Open your own free online store on Digit Socialz — your store link, your products and prices, orders straight to your WhatsApp. Apply from your account; admin reviews every store before it opens."
    : store.status === "pending"
      ? `${store.name} (${store.slug}.digitsocialz.com.ng) is pending admin approval. Your store stays hidden until approved — you can add draft products meanwhile.`
      : store.status === "active"
        ? `${store.name} is approved and open at ${store.slug}.digitsocialz.com.ng. Manage products, orders and plans.`
        : store.status === "rejected"
          ? `Your application for ${store.name} needs changes${store.rejectionReason ? `: ${store.rejectionReason}` : "."} Fix the details and resubmit.`
          : `${store.name} is suspended. Contact support for help.`;
  const cta = !store
    ? "Become a seller"
    : store.status === "rejected"
      ? "Fix & resubmit application"
      : store.status === "pending"
        ? "View application status"
        : "Open my store";

  return (
    <section
      aria-labelledby={id}
      className="card min-w-0 max-w-full border-accent/40 p-5 sm:p-6"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
          <BagIcon className="h-5 w-5" />
        </span>
        <h2
          id={id}
          className="min-w-0 flex-1 text-lg font-extrabold tracking-tight text-cream"
        >
          {title}
        </h2>
        <span className="shrink-0 rounded-full border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-extrabold text-accent">
          {badge}
        </span>
      </div>
      <p className="mt-2.5 text-sm leading-relaxed text-muted">{body}</p>
      <Link
        href="/account/store"
        className="btn-primary mt-4 inline-flex min-h-[52px] w-full items-center justify-center gap-2 px-5 py-3 sm:w-auto sm:min-w-52"
      >
        {cta} <ArrowRightIcon className="h-4 w-4" />
      </Link>
    </section>
  );
}
