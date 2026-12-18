// Category is free text so the admin can create new categories anytime
// (e.g. "AI Tools", "Editing", "VPNs") without a code change.
export type Category = string;

export interface Variant {
  id: string;            // unique, e.g. "capcut-pro-1m"
  label: string;         // "1 Month"
  durationDays: number;
  priceNgn: number;      // whole naira
  compareAtNgn?: number; // crossed-out price
  active: boolean;       // inactive plans are hidden + cannot be bought
  demoStock?: number;    // seed stock for demo mode only (seed data)
}

export interface Product {
  slug: string;
  name: string;
  category: Category;
  tagline: string;
  description: string;
  features: string[];
  /** Admin-uploaded logo (Supabase Storage public URL; data URL in
   *  demo mode). Null/absent = round orange first-letter badge. */
  logoUrl?: string | null;
  /** Legacy columns kept for DB compatibility; no longer displayed. */
  emoji?: string;
  gradient?: string;
  badge?: string;        // e.g. "Best Seller"
  rating: number;
  sales: number;
  warrantyDays: number;
  deliveryNote: string;
  active: boolean;       // inactive products are hidden from the storefront
  featured: boolean;     // featured products lead the home "Popular right now"
  createdAt?: string;    // catalogue creation time ("New" section); absent on seed data
  variants: Variant[];
}

export type OrderStatus = "pending_payment" | "paid" | "delivered" | "failed" | "refunded";

/** How an order was (or will be) paid. Legacy orders default to Paystack. */
export type PaymentMethod = "paystack" | "wallet";

export interface OrderItem {
  variantId: string;
  productSlug: string;
  productName: string;
  /** Logo snapshot at purchase time (survives product edits/deletes). */
  logoUrl?: string | null;
  variantLabel: string;
  unitPriceNgn: number;
  qty: number;
}

export interface Order {
  id: string;                    // e.g. "ORD-8F3K2A9QX4" (crypto-random, 10 chars)
  reference: string;             // payment reference (Paystack ref, wallet debit ref, or demo ref)
  /** Supabase Auth uid (or demo account id) that placed the order.
   *  Null/absent on legacy guest orders placed before accounts/wallet. */
  userId?: string | null;
  paymentMethod?: PaymentMethod;
  customerName: string;
  email: string;
  whatsapp: string;
  items: OrderItem[];
  totalNgn: number;
  status: OrderStatus;
  createdAt: string;
  paidAt?: string;
}

export interface InventoryItem {
  id: string;
  variantId: string;
  secret: string;   // the account details / code delivered to the buyer
  status: "available" | "sold";
  orderId?: string;
  createdAt: string;
  soldAt?: string;
}

export interface Delivery {
  id: string;
  orderId: string;
  variantId: string;
  inventoryItemId: string;
  secret: string;
  deliveredAt: string;
  channel: "web" | "email" | "whatsapp";
}

/* ================= Customer wallet =================
 * Money is integer kobo in the database/ledger (100 kobo = ₦1) and
 * whole naira in the UI (deposits/orders are whole-naira amounts).
 * amountKobo is SIGNED: credits positive, debits negative.
 * balanceAfterKobo is null while a transaction is pending/failed
 * (it never moved the balance).
 */

export type WalletTransactionType = "deposit" | "payment" | "refund" | "adjustment";
export type WalletTransactionStatus = "pending" | "successful" | "failed";

export interface WalletTransaction {
  id: string;
  userId: string;
  type: WalletTransactionType;
  amountKobo: number;                 // signed
  balanceAfterKobo: number | null;
  status: WalletTransactionStatus;
  reference: string;                  // unique idempotency key
  orderCode?: string | null;
  description?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WalletSummary {
  /** True when the wallet tables/RPCs are not in the database yet
   *  (supabase/wallet.sql not run) or the account has no wallet id.
   *  The UI shows a friendly "being set up" state; Paystack checkout
   *  is unaffected. */
  setupPending: boolean;
  demo: boolean;
  balanceKobo: number;
  balanceNgn: number;
  transactions: WalletTransaction[];
  /** Pagination (newest first): true when older transactions exist
   *  beyond this page; pass nextOffset as the next offset. */
  hasMore?: boolean;
  nextOffset?: number;
  message?: string;
}
