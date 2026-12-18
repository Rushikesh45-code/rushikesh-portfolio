"use client";

import GradientASCII from "./gradient-ascii";

export function HeroAscii() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,#000_55%,transparent_100%)]"
    >
      <GradientASCII
        shape="horizon"
        colors={["#3d0a07", "#B3261E", "#E8352B", "#D9A441"]}
        characters=" .:-=+*#%@"
        cellSize={16}
        density={0.7}
        glyphOpacity={0.6}
        gradientOpacity={0.3}
        glow={0.12}
        flicker={0.2}
        softness={0.6}
        scale={1.1}
        flow={0.5}
        speed={0.6}
        grain={0.05}
        depthOfField={0}
        variation={0}
        mouseInteraction
        scrambleRadius={0.1}
        clickEffect="wave"
        intro
        lightMode={false}
        dpr={1.5}
        fontFamily={
          '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
        }
      />
    </div>
  );
}
