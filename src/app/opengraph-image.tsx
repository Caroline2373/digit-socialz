import { ImageResponse } from "next/og";
import { LOGO_LOCKUP_DATA_URI } from "@/lib/logo-data";

export const alt =
  "Digit Socialz — accounts in naira, delivered automatically.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Social share card: warm near-black base, solid surface panel,
 * one orange accent, exact owner-supplied logo lockup. No glow. */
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
        background: "#FFFFFF",
        color: "#171321",
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center" }}>
        {/* Exact supplied lockup artwork, transparent background. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={LOGO_LOCKUP_DATA_URI} width={560} height={210} alt="" />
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
            color: "#7C1DFF",
          }}
        >
          <div
            style={{
              width: 44,
              height: 5,
              borderRadius: 999,
              background: "#FF7A00",
              display: "flex",
            }}
          />
          Automated delivery after payment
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
          <span style={{ color: "#FF7A00" }}>Delivered automatically.</span>
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 28,
            color: "#5B5566",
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
              border: "1px solid #E7DFD4",
              background: "#FFFFFF",
              fontSize: 21,
              fontWeight: 600,
              color: "#5B5566",
            }}
          >
            <span style={{ color: "#FF7A00" }}>•</span>
            {label}
          </div>
        ))}
      </div>
    </div>,
    { ...size },
  );
}
