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
      <h1 className="page-title">My profile</h1>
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
