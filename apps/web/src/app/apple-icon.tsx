import { ImageResponse } from "next/og";
import { loadLocalOgFont } from "@/lib/og-fonts";

export const runtime = "nodejs";
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default async function AppleIcon() {
  const fontBold = await loadLocalOgFont(
    "barlow-condensed-latin-700-normal.woff",
  );

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#0B0B0C",
          color: "#ECE8E1",
          fontFamily: '"Barlow Condensed"',
          fontSize: 102,
          fontWeight: 700,
          letterSpacing: "0.06em",
          borderTop: "6px solid #E8352B",
          gap: 10,
        }}
      >
        <span>RS</span>
        <div
          style={{
            width: 18,
            height: 18,
            backgroundColor: "#E8352B",
            marginTop: 42,
            display: "flex",
          }}
        />
      </div>
    ),
    {
      ...size,
      fonts: [
        {
          name: "Barlow Condensed",
          data: fontBold,
          weight: 700,
          style: "normal",
        },
      ],
    },
  );
}
