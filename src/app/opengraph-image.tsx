import { ImageResponse } from "next/og";

export const alt =
  "Digit Socialz — accounts in naira, delivered automatically.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Social share card: dark store background, orange gradient accent, brand + tagline. */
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
        background: "#080706",
        color: "#ffffff",
        fontFamily: "sans-serif",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Orange gradient glow, top-right */}
      <div
        style={{
          position: "absolute",
          top: -260,
          right: -180,
          width: 640,
          height: 640,
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(249,93,22,0.55) 0%, rgba(251,191,36,0.18) 45%, rgba(8,7,6,0) 70%)",
          display: "flex",
        }}
      />
      {/* Orange gradient glow, bottom-left */}
      <div
        style={{
          position: "absolute",
          bottom: -300,
          left: -160,
          width: 560,
          height: 560,
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(234,67,12,0.35) 0%, rgba(8,7,6,0) 70%)",
          display: "flex",
        }}
      />

      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <div
          style={{
            width: 72,
            height: 72,
            borderRadius: 999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background:
              "linear-gradient(145deg, #ffb020 0%, #f95d16 42%, #ea430c 72%, #b92c05 100%)",
            border: "2px solid rgba(255,214,170,0.65)",
            boxShadow:
              "inset 0 2px 0 rgba(255,255,255,0.75), inset 0 -6px 0 rgba(122,32,2,0.55), 0 6px 14px rgba(0,0,0,0.55), 0 0 36px rgba(249,93,22,0.75), 0 0 72px rgba(249,93,22,0.4)",
            textShadow: "0 2px 0 rgba(122,32,2,0.8)",
            fontSize: 40,
            fontWeight: 900,
            color: "#ffffff",
          }}
        >
          D
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 34,
            fontWeight: 800,
            letterSpacing: -0.5,
          }}
        >
          <span>Digit</span>
          <span style={{ color: "#fb7c3c" }}>Socialz</span>
        </div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            fontSize: 20,
            fontWeight: 800,
            letterSpacing: 4,
            textTransform: "uppercase",
            color: "#fb7c3c",
          }}
        >
          <div
            style={{
              width: 44,
              height: 5,
              borderRadius: 999,
              background: "linear-gradient(90deg, #f95d16, #fbbf24)",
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
            fontWeight: 900,
            lineHeight: 1.04,
            letterSpacing: -2,
          }}
        >
          <span>Accounts in naira.</span>
          <span style={{ color: "#f95d16" }}>Delivered automatically.</span>
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 28,
            color: "#d4d4d8",
            lineHeight: 1.4,
          }}
        >
          AI tools, CapCut Pro, design and streaming accounts — priced for
          Nigeria.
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
              border: "1px solid rgba(249,93,22,0.45)",
              background: "rgba(249,93,22,0.12)",
              fontSize: 21,
              fontWeight: 700,
              color: "#fda674",
            }}
          >
            <span style={{ color: "#fb7c3c" }}>✓</span>
            {label}
          </div>
        ))}
      </div>
    </div>,
    { ...size },
  );
}
