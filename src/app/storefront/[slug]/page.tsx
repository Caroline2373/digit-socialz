import { redirect } from "next/navigation";
// Seller stores removed completely in v28. Data/backend preserved; no UI.
export default function RemovedSellerRoute() { redirect("/"); }
