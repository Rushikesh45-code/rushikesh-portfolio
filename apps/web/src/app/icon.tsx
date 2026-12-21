import { ImageResponse } from "next/og";
import { loadLocalOgFont } from "@/lib/og-fonts";

export const runtime = "nodejs";
export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default async function Icon() {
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
          fontSize: 19,
          fontWeight: 700,
          letterSpacing: "0.04em",
          border: "1px solid #27272A",
          borderRadius: 6,
          gap: 2,
        }}
      >
        <span>RS</span>
        <div
          style={{
            width: 4,
            height: 4,
            backgroundColor: "#E8352B",
            marginTop: 7,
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
