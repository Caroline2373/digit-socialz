import { requireCustomer } from "@/lib/customer-auth";
import ProfileClient from "@/components/ProfileClient";
import SellerEntryCard from "@/components/SellerEntryCard";
import { getStoreForOwner } from "@/lib/seller-stores";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "My Profile",
  description: "Edit your Digit Socialz profile picture, name, phone number and password.",
  robots: { index: false, follow: false },
};

/** Private profile page — signed-in customers only, own account only. */
export default async function ProfilePage() {
  const customer = await requireCustomer("/account/profile");
  const sellerStore = await getStoreForOwner(customer.id).catch(() => null);
  return (
    <div className="mx-auto w-full min-w-0 max-w-3xl pb-32 pt-6 sm:pt-8 md:pb-10">
      <p className="eyebrow">Your account</p>
      <h1 className="page-title mt-1.5">My profile</h1>
      <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-muted">
        Your picture, name and password — private to your account, and shown
        across the store once saved.
      </p>
      <div className="mt-6">
        <SellerEntryCard store={sellerStore} id="profile-seller-title" />
      </div>
      <div className="mt-6">
        <ProfileClient
          initialName={customer.name ?? ""}
          initialPhone={customer.phone ?? ""}
          email={customer.email}
          initialAvatarUrl={customer.avatarUrl ?? null}
        />
      </div>
    </div>
  );
}
