import {
  isSafeExternalOrLocalHref,
  isTodoPlaceholder,
  type SiteConfig,
} from "@portfolio/shared";

export function getSiteUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const explicitUrl = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicitUrl) {
    return explicitUrl.replace(/\/+$/, "");
  }

  const vercelProdUrl = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercelProdUrl) {
    const withProtocol = /^https?:\/\//i.test(vercelProdUrl)
      ? vercelProdUrl
      : `https://${vercelProdUrl}`;
    return withProtocol.replace(/\/+$/, "");
  }

  return "http://localhost:3000";
}

export interface PersonJsonLd {
  "@context": "https://schema.org";
  "@type": "Person";
  name: string;
  url: string;
  description?: string;
  sameAs?: string[];
}

export function buildPersonJsonLd(
  site: Pick<SiteConfig, "name" | "tagline" | "socials">,
  siteUrl: string,
): PersonJsonLd {
  const sameAs = site.socials
    .filter((social) => {
      const label = social.label.trim().toLowerCase();
      return (
        (label === "github" || label === "linkedin") &&
        isSafeExternalOrLocalHref(social.href) &&
        social.href.startsWith("https://")
      );
    })
    .map((social) => social.href);

  const description =
    site.tagline.trim().length > 0 && !isTodoPlaceholder(site.tagline)
      ? site.tagline
      : undefined;

  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: site.name,
    url: siteUrl,
    ...(description ? { description } : {}),
    ...(sameAs.length > 0 ? { sameAs } : {}),
  };
}
