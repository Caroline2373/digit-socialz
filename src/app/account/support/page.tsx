import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentCustomer, hasRefreshCookie } from "@/lib/customer-auth";
import { listTicketsForCustomer } from "@/lib/support";
import { HeadsetIcon, ChevronRightIcon } from "@/components/icons";
import { requireSection } from "@/lib/sections";

export const dynamic = "force-dynamic";
export const metadata = { title: "My support", robots: { index: false, follow: false } };

const STATUS_LABEL: Record<string, string> = {
  new: "Received", open: "Being looked at", waiting: "Support replied", resolved: "Resolved",
};
const fmt = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

export default async function MySupportPage() {
  await requireSection("support");
  const customer = await getCurrentCustomer();
  if (!customer) {
    if (await hasRefreshCookie()) redirect("/api/auth/refresh?next=/account/support");
    redirect("/login?next=/account/support&reason=signin");
  }
  const { tickets } = await listTicketsForCustomer(customer).catch(() => ({ tickets: [], setupPending: true }));
  const unread = tickets.filter((t) => t.unreadForCustomer).length;
  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl pb-16 pt-6 sm:pt-8 md:pb-6">
      <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight text-cream">
        <HeadsetIcon className="h-6 w-6 text-accent" /> My support
        {unread > 0 && (
          <span className="grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 text-xs font-extrabold text-on-accent">{unread}</span>
        )}
      </h1>
      <p className="mt-1 text-sm text-muted">Your tickets and support replies, in one place.</p>
      <Link href="/contact" className="btn-primary mt-4 flex min-h-12 w-full items-center justify-center px-6 py-3 sm:w-auto">
        Raise a new ticket
      </Link>
      {tickets.length === 0 ? (
        <div className="card mt-5 p-6 text-sm leading-relaxed text-muted">
          No tickets yet. Tap “Raise a new ticket” above and support will reply here and by email.
        </div>
      ) : (
        <ul className="mt-5 space-y-2.5">
          {tickets.map((t) => (
            <li key={t.ref}>
              <Link href={`/account/support/${t.ref}`}
                className={`card flex min-h-[72px] min-w-0 items-center gap-3 p-4 transition duration-150 hover:border-accent/60 ${t.unreadForCustomer ? "border-accent/60" : ""}`}>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    {t.unreadForCustomer && <span aria-label="Unread reply" className="h-2.5 w-2.5 shrink-0 rounded-full bg-accent" />}
                    <span className={`min-w-0 truncate text-sm text-cream ${t.unreadForCustomer ? "font-extrabold" : "font-bold"}`}>{t.subject}</span>
                    <span className="shrink-0 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-xs font-extrabold text-accent">
                      {STATUS_LABEL[t.status] ?? t.status}
                    </span>
                  </span>
                  <span className="mt-1 block truncate text-sm text-muted">
                    {t.lastPublicMessage
                      ? `${t.lastPublicMessage.senderType === "customer" ? "You: " : "Support: "}${t.lastPublicMessage.body}`
                      : t.ref}
                  </span>
                  <span className="mt-0.5 block text-xs text-faint">{t.ref} · {fmt(t.lastMessageAt)}</span>
                </span>
                <ChevronRightIcon className="h-5 w-5 shrink-0 text-faint" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
