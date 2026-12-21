import { ImageResponse } from "next/og";
import { loadLocalOgFont } from "@/lib/og-fonts";

export const runtime = "nodejs";
export const alt = "Rushikesh Shedage — Aspiring Backend Engineer";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage() {
  const [fontBold, fontMedium] = await Promise.all([
    loadLocalOgFont("barlow-condensed-latin-700-normal.woff"),
    loadLocalOgFont("barlow-condensed-latin-500-normal.woff"),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#0B0B0C",
          color: "#ECE8E1",
          fontFamily: '"Barlow Condensed"',
          position: "relative",
        }}
      >
        {/* Top racing red stripe */}
        <div
          style={{
            width: "100%",
            height: 8,
            backgroundColor: "#E8352B",
            display: "flex",
          }}
        />

        {/* Center geometric frame */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            padding: "64px 80px",
            gap: 20,
          }}
        >
          {/* Minimal RS monogram */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              fontSize: 30,
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: "#ECE8E1",
            }}
          >
            <span>RS</span>
            <div
              style={{
                width: 8,
                height: 8,
                backgroundColor: "#E8352B",
                display: "flex",
              }}
            />
          </div>

          <div
            style={{
              fontSize: 96,
              fontWeight: 700,
              letterSpacing: "-0.02em",
              lineHeight: 0.98,
              color: "#ECE8E1",
              textTransform: "uppercase",
              display: "flex",
            }}
          >
            Rushikesh Shedage
          </div>

          <div
            style={{
              fontSize: 40,
              fontWeight: 500,
              letterSpacing: "0.14em",
              color: "#D9A441",
              textTransform: "uppercase",
              display: "flex",
            }}
          >
            Aspiring Backend Engineer
          </div>
        </div>

        {/* Bottom subtle border accent */}
        <div
          style={{
            width: "100%",
            padding: "0 80px 44px 80px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div
            style={{
              width: 140,
              height: 3,
              backgroundColor: "#D9A441",
              display: "flex",
            }}
          />
          <div
            style={{
              width: 16,
              height: 16,
              borderRight: "2px solid #27272A",
              borderBottom: "2px solid #27272A",
              display: "flex",
            }}
          />
        </div>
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
        {
          name: "Barlow Condensed",
          data: fontMedium,
          weight: 500,
          style: "normal",
        },
      ],
    },
  );
}
