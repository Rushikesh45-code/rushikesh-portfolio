import { describe, expect, it } from "vitest";
import { buildPersonJsonLd, getSiteUrl } from "../src/lib/site-url";

describe("getSiteUrl", () => {
  it("prefers NEXT_PUBLIC_SITE_URL and strips trailing slashes", () => {
    expect(
      getSiteUrl({
        NEXT_PUBLIC_SITE_URL: "https://rushikesh.example.com///",
        VERCEL_PROJECT_PRODUCTION_URL: "ignored.vercel.app",
      }),
    ).toBe("https://rushikesh.example.com");
  });

  it("falls back to https://VERCEL_PROJECT_PRODUCTION_URL when NEXT_PUBLIC_SITE_URL is unset", () => {
    expect(
      getSiteUrl({
        NEXT_PUBLIC_SITE_URL: "   ",
        VERCEL_PROJECT_PRODUCTION_URL: "portfolio-example.vercel.app/",
      }),
    ).toBe("https://portfolio-example.vercel.app");
  });

  it("handles VERCEL_PROJECT_PRODUCTION_URL if protocol is already included", () => {
    expect(
      getSiteUrl({
        VERCEL_PROJECT_PRODUCTION_URL: "https://custom.vercel.app/",
      }),
    ).toBe("https://custom.vercel.app");
  });

  it("falls back to http://localhost:3000 when neither env var is set", () => {
    expect(getSiteUrl({})).toBe("http://localhost:3000");
  });
});

describe("buildPersonJsonLd", () => {
  it("includes only verified public fields and safe GitHub/LinkedIn socials", () => {
    const ld = buildPersonJsonLd(
      {
        name: "Rushikesh Shedage",
        tagline: "Building reliable backend systems.",
        socials: [
          { label: "GitHub", href: "https://github.com/Rushikesh45-code" },
          { label: "LinkedIn", href: "https://www.linkedin.com/in/rushikeshshedage/" },
          { label: "Email", href: "mailto:private@example.test" },
          { label: "TODO", href: "TODO: add link" },
        ],
      },
      "https://portfolio.example.test",
    );

    expect(ld).toEqual({
      "@context": "https://schema.org",
      "@type": "Person",
      name: "Rushikesh Shedage",
      url: "https://portfolio.example.test",
      description: "Building reliable backend systems.",
      sameAs: [
        "https://github.com/Rushikesh45-code",
        "https://www.linkedin.com/in/rushikeshshedage/",
      ],
    });
    expect("email" in ld).toBe(false);
    expect("address" in ld).toBe(false);
    expect("telephone" in ld).toBe(false);
  });
});
