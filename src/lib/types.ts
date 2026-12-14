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
  emoji: string;         // placeholder visual until real logos are added
  gradient: string;      // tailwind gradient classes for the card art
  badge?: string;        // e.g. "Best Seller"
  rating: number;
  sales: number;
  warrantyDays: number;
  deliveryNote: string;
  active: boolean;       // inactive products are hidden from the storefront
  featured: boolean;     // featured products lead the home "Best sellers"
  variants: Variant[];
}

export type OrderStatus = "pending_payment" | "paid" | "delivered" | "failed" | "refunded";

export interface OrderItem {
  variantId: string;
  productSlug: string;
  productName: string;
  variantLabel: string;
  unitPriceNgn: number;
  qty: number;
}

export interface Order {
  id: string;                    // e.g. "ORD-8F3K2A"
  reference: string;             // payment reference (Paystack ref or demo ref)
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
