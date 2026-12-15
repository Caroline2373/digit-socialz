import { ImageResponse } from "next/og";

export const alt =
  "Digit Socialz — accounts in naira, delivered automatically.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Social share card: warm near-black base, solid surface panel,
 * one orange accent, swoosh D mark. No glow. */
export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        background: "#0B0908",
        color: "#F7F2EE",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <svg width="96" height="72" viewBox="0 0 64 48">
          <defs>
            <linearGradient id="lg" x1="0" y1="0" x2="64" y2="48" gradientUnits="userSpaceOnUse">
              <stop offset="0" stopColor="#FF8A00" />
              <stop offset="0.55" stopColor="#F97316" />
              <stop offset="1" stopColor="#E11D12" />
            </linearGradient>
          </defs>
          <path fill="url(#lg)" d="M8 5h24c14 0 25 8 26.5 17C44 15 28 21 17 31c3-10-2-20-9-26Z" />
          <path fill="url(#lg)" d="M58.5 26C57 37 45 44 32 44H16c5-4-3-6-13.5-.5C20 31 40 24 58.5 26Z" />
        </svg>
        <div
          style={{
            display: "flex",
            fontSize: 34,
            fontWeight: 800,
            letterSpacing: -0.5,
          }}
        >
          <span>Digit</span>
          <span style={{ color: "#F97316" }}>Socialz</span>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            fontSize: 20,
            fontWeight: 700,
            letterSpacing: 4,
            textTransform: "uppercase",
            color: "#F97316",
          }}
        >
          <div
            style={{
              width: 44,
              height: 5,
              borderRadius: 999,
              background: "#F97316",
              display: "flex",
            }}
          />
          Automated delivery · Open 24/7
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            fontSize: 84,
            fontWeight: 800,
            lineHeight: 1.04,
            letterSpacing: -2,
          }}
        >
          <span>Accounts in naira.</span>
          <span style={{ color: "#F97316" }}>Delivered automatically.</span>
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 28,
            color: "#B8ABA3",
            lineHeight: 1.4,
          }}
        >
          AI tools, CapCut Pro, design and streaming accounts — priced in
          naira.
        </div>
      </div>

      <div style={{ display: "flex", gap: 14 }}>
        {[
          "Automatic email delivery",
          "Replacement warranty",
          "Paystack secure checkout",
        ].map((label) => (
          <div
            key={label}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "12px 22px",
              borderRadius: 999,
              border: "1px solid #2A2320",
              background: "#161211",
              fontSize: 21,
              fontWeight: 600,
              color: "#B8ABA3",
            }}
          >
            <span style={{ color: "#F97316" }}>•</span>
            {label}
          </div>
        ))}
      </div>
    </div>,
    { ...size },
  );
}
