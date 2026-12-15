import type { Metadata } from "next";

/**
 * DIAGNOSTIC ONLY — remove once the Chrome Android wallet glitch
 * is resolved (also remove "/plain-test" from SiteChrome).
 *
 * Purpose: isolate device/Chrome vs app code in ~10 seconds.
 * This page deliberately uses NO Tailwind classes, NO app chrome
 * (SiteChrome renders it standalone), no animation, no shadow,
 * no gradient, no translucent colour — only plain elements with
 * inline solid-hex styles, repeated Amount label/input/button
 * sections (the exact elements that ghost on the wallet), a long
 * scroll, and one fixed bottom bar like the tab bar.
 *
 * How to read the result on the user's phone (Chrome):
 * - Glitches here too  -> Chrome/device GPU issue, not app code;
 *   next steps are device-side (Chrome update, GPU raster flags,
 *   other-device comparison).
 * - Clean here, glitchy wallet -> something app-specific remains;
 *   next strip is static bottom nav / system font / zero radius.
 */
export const metadata: Metadata = {
  title: "Plain test",
  robots: { index: false, follow: false },
};

const SECTIONS = Array.from({ length: 12 }, (_, i) => i + 1);

export default function PlainTestPage() {
  return (
    <div
      style={{
        background: "#080706",
        color: "#faf7f2",
        fontFamily: "system-ui, sans-serif",
        padding: "16px 14px 96px",
        maxWidth: 640,
        margin: "0 auto",
      }}
    >
      <h1 style={{ fontSize: 24, margin: "8px 0" }}>Plain test page</h1>
      <p style={{ fontSize: 14, lineHeight: 1.5, color: "#d6d3d1" }}>
        Scroll up and down fast. If the Amount labels, inputs or orange
        buttons repeat, tear or leave ghosts here too, the problem is
        Chrome/the phone, not the store code. If this page is clean but
        the wallet glitches, tell Muse — that points back at the app.
      </p>
      {SECTIONS.map((n) => (
        <section
          key={n}
          style={{
            background: "#171310",
            border: "1px solid #2e2720",
            borderRadius: 8,
            padding: 20,
            marginTop: 16,
          }}
        >
          <h2 style={{ fontSize: 18, margin: "0 0 4px" }}>
            Top up your wallet {n}
          </h2>
          <p style={{ fontSize: 13, color: "#a8a29e", margin: "0 0 16px" }}>
            Pay securely with Paystack (card or bank transfer).
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {["₦1,000", "₦2,500", "₦5,000", "₦10,000", "₦20,000"].map(
              (amount) => (
                <span
                  key={amount}
                  style={{
                    background: "#14110e",
                    border: "1px solid #332a21",
                    borderRadius: 8,
                    padding: "10px 16px",
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  {amount}
                </span>
              ),
            )}
          </div>
          <label
            htmlFor={`plain-amount-${n}`}
            style={{
              display: "block",
              fontSize: 14,
              fontWeight: 600,
              margin: "16px 0 6px",
            }}
          >
            Amount (₦)
          </label>
          <input
            id={`plain-amount-${n}`}
            type="text"
            inputMode="numeric"
            placeholder="e.g. 5000"
            style={{
              width: "100%",
              boxSizing: "border-box",
              background: "#100e0c",
              border: "1px solid #574a3d",
              borderRadius: 6,
              color: "#ffffff",
              fontSize: 16,
              padding: "12px 16px",
            }}
          />
          <button
            type="button"
            style={{
              width: "100%",
              background: "#ea430c",
              border: "none",
              borderRadius: 8,
              color: "#ffffff",
              fontSize: 15,
              fontWeight: 700,
              padding: "14px 20px",
              marginTop: 20,
            }}
          >
            Top up with Paystack
          </button>
          <h3 style={{ fontSize: 16, margin: "24px 0 0" }}>Wallet history</h3>
          <p style={{ fontSize: 13, color: "#a8a29e" }}>
            No wallet activity yet.
          </p>
        </section>
      ))}
      <nav
        aria-label="Plain test bottom bar"
        style={{
          position: "fixed",
          left: 0,
          right: 0,
          bottom: 0,
          background: "#100e0c",
          borderTop: "1px solid #26201a",
          color: "#d6d3d1",
          display: "flex",
          justifyContent: "space-around",
          padding: "14px 0",
          fontSize: 11,
          fontWeight: 700,
        }}
      >
        <span>Home</span>
        <span>Shop</span>
        <span>Bag</span>
        <span>Purchases</span>
        <span>Support</span>
      </nav>
    </div>
  );
}
