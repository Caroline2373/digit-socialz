/** Client-safe section constants (no server imports). */
export const SECTION_KEYS = ["products", "vtu", "boost", "sms", "support"] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];
export type SectionVisibility = Record<SectionKey, boolean>;

export const SECTION_LABELS: Record<SectionKey, { label: string; help: string }> = {
  products: { label: "Products / Shop", help: "Shop, product pages, search, bag and checkout. Off = completely hidden from customers." },
  vtu: { label: "Data & airtime", help: "The Data & airtime page and purchases." },
  boost: { label: "Boost", help: "The Boost page and orders. Boost provider switches still apply on top of this." },
  sms: { label: "SMS verification", help: "SMS verification numbers page and orders. Off = completely hidden until tested." },
  support: { label: "Support tickets", help: "Contact page ticket form and My support. Telegram chat stays available." },
};

export const DEFAULT_SECTIONS: SectionVisibility = {
  products: false,
  vtu: true,
  boost: true,
  sms: false,
  support: true,
};
