import {
  ProjectMediaSchema,
  ProjectsFileSchema,
  driveImageUrl,
  driveVideoThumbUrl,
  extractDriveFileId,
  parseMediaLink,
  youtubeThumbUrl,
} from "@portfolio/shared";
import { describe, expect, it } from "vitest";
import { normalizeProjectsFileForSave } from "@/lib/form-utils";
import { computeScrollArrows, detectSwipeDirection } from "@/lib/media-gallery";

const SAMPLE_DRIVE_ID = "1jaoQJ1cN5_sZD8ceLOuJ5B7b3lTg8yc1";
const SAMPLE_YT_ID = "ucjTYSVwFAU";

describe("parseMediaLink & URL builders", () => {
  it("accepts all documented Google Drive URL formats and bare IDs", () => {
    const driveUrls = [
      `https://drive.google.com/file/d/${SAMPLE_DRIVE_ID}/view`,
      `https://drive.google.com/file/d/${SAMPLE_DRIVE_ID}/preview`,
      `https://drive.google.com/file/d/${SAMPLE_DRIVE_ID}/view?usp=sharing`,
      `https://drive.google.com/open?id=${SAMPLE_DRIVE_ID}`,
      `https://drive.google.com/uc?id=${SAMPLE_DRIVE_ID}&export=view`,
      `https://drive.usercontent.google.com/download?id=${SAMPLE_DRIVE_ID}&export=download`,
      SAMPLE_DRIVE_ID,
    ];

    for (const url of driveUrls) {
      expect(parseMediaLink(url)).toEqual({ kind: "drive", id: SAMPLE_DRIVE_ID });
    }
  });

  it("accepts all documented YouTube URL formats and ignores extra params", () => {
    const ytUrls = [
      `https://youtube.com/watch?v=${SAMPLE_YT_ID}`,
      `https://www.youtube.com/watch?v=${SAMPLE_YT_ID}&t=42s&list=PL123`,
      `https://m.youtube.com/watch?v=${SAMPLE_YT_ID}&feature=share`,
      `https://youtu.be/${SAMPLE_YT_ID}?si=abcdef123`,
      `https://youtube.com/shorts/${SAMPLE_YT_ID}?feature=share`,
      `https://www.youtube.com/embed/${SAMPLE_YT_ID}?rel=0`,
    ];

    for (const url of ytUrls) {
      expect(parseMediaLink(url)).toEqual({ kind: "youtube", id: SAMPLE_YT_ID });
    }
  });

  it("rejects Drive folders, Google Docs/Sheets/Slides, foreign hosts, dangerous schemes, and bad IDs", () => {
    const folder = parseMediaLink(
      "https://drive.google.com/drive/folders/1abcDefGhIjKlMnOpQrStUv",
    );
    expect(folder).toEqual({
      kind: "invalid",
      reason: "That is a folder link. Open the file itself and copy its link.",
    });

    for (const docsUrl of [
      "https://docs.google.com/document/d/1abcDefGhIjKlMnOpQrStUv/edit",
      "https://docs.google.com/spreadsheets/d/1abcDefGhIjKlMnOpQrStUv/edit",
      "https://docs.google.com/presentation/d/1abcDefGhIjKlMnOpQrStUv/edit",
    ]) {
      const res = parseMediaLink(docsUrl);
      expect(res.kind).toBe("invalid");
    }

    for (const foreignUrl of [
      "https://example.com/image.png",
      "https://res.cloudinary.com/demo/image/upload/sample.jpg",
      "https://imgur.com/gallery/abc1234567",
    ]) {
      expect(parseMediaLink(foreignUrl)).toEqual({
        kind: "invalid",
        reason: "Only Google Drive and YouTube links are supported.",
      });
    }

    expect(parseMediaLink("javascript:alert(1)").kind).toBe("invalid");
    expect(parseMediaLink("data:image/png;base64,iVBORw0KGgo=").kind).toBe(
      "invalid",
    );
    expect(parseMediaLink("short").kind).toBe("invalid");
    expect(parseMediaLink("https://youtu.be/short").kind).toBe("invalid");
    expect(
      parseMediaLink("https://drive.google.com/file/d/short/view").kind,
    ).toBe("invalid");
  });

  it("builds Drive image, Drive video thumbnail, and YouTube thumbnail URLs", () => {
    expect(driveImageUrl(SAMPLE_DRIVE_ID, 1600)).toBe(
      `https://lh3.googleusercontent.com/d/${SAMPLE_DRIVE_ID}=w1600`,
    );
    expect(driveVideoThumbUrl(SAMPLE_DRIVE_ID, 400)).toBe(
      `https://drive.google.com/thumbnail?id=${SAMPLE_DRIVE_ID}&sz=w400`,
    );
    expect(youtubeThumbUrl(SAMPLE_YT_ID)).toBe(
      `https://i.ytimg.com/vi/${SAMPLE_YT_ID}/hqdefault.jpg`,
    );
  });

  it("extractDriveFileId preserves certificate preview behavior and rejects folders/YouTube/Docs", () => {
    expect(
      extractDriveFileId(
        `https://drive.google.com/file/d/${SAMPLE_DRIVE_ID}/view?usp=sharing`,
      ),
    ).toBe(SAMPLE_DRIVE_ID);
    expect(
      extractDriveFileId(`https://drive.google.com/open?id=${SAMPLE_DRIVE_ID}`),
    ).toBe(SAMPLE_DRIVE_ID);
    expect(
      extractDriveFileId(
        "https://drive.google.com/drive/folders/1abcDefGhIjKlMnOpQrStUv",
      ),
    ).toBeNull();
    expect(
      extractDriveFileId(`https://youtu.be/${SAMPLE_YT_ID}`),
    ).toBeNull();
    expect(
      extractDriveFileId(
        "https://docs.google.com/document/d/1abcDefGhIjKlMnOpQrStUv/edit",
      ),
    ).toBeNull();
  });
});

describe("ProjectMediaSchema & normalizer compatibility", () => {
  it("validates old src images and new Drive id images while rejecting ambiguous or incomplete entries", () => {
    expect(
      ProjectMediaSchema.safeParse({
        type: "image",
        src: "/screenshots/legacy.png",
        alt: "Legacy screenshot",
      }).success,
    ).toBe(true);

    expect(
      ProjectMediaSchema.safeParse({
        type: "image",
        provider: "drive",
        id: SAMPLE_DRIVE_ID,
        alt: "Drive screenshot",
        caption: "Main view",
      }).success,
    ).toBe(true);

    // Rejects both src and provider/id
    expect(
      ProjectMediaSchema.safeParse({
        type: "image",
        src: "/screenshots/legacy.png",
        provider: "drive",
        id: SAMPLE_DRIVE_ID,
        alt: "Conflicting screenshot",
      }).success,
    ).toBe(false);

    // Rejects neither src nor id
    expect(
      ProjectMediaSchema.safeParse({
        type: "image",
        alt: "Missing source",
      }).success,
    ).toBe(false);

    // Rejects caption > 120 chars
    expect(
      ProjectMediaSchema.safeParse({
        type: "image",
        provider: "drive",
        id: SAMPLE_DRIVE_ID,
        alt: "Screenshot",
        caption: "A".repeat(121),
      }).success,
    ).toBe(false);
  });

  it("normalizeProjectsFileForSave preserves Drive media items and omits blank captions", () => {
    const normalized = normalizeProjectsFileForSave({
      projects: [
        {
          id: "demo",
          slug: "demo",
          title: "Demo",
          summary: "Summary",
          tags: ["Python"],
          featured: true,
          media: [
            {
              type: "image",
              provider: "drive",
              id: SAMPLE_DRIVE_ID,
              alt: "Drive screen",
              caption: "   ",
            },
            {
              type: "video",
              provider: "youtube",
              id: SAMPLE_YT_ID,
              title: "Demo video",
              caption: "Short demo",
            },
          ],
        },
      ],
    });

    expect(ProjectsFileSchema.safeParse(normalized).success).toBe(true);
    const firstMedia = normalized.projects[0]?.media?.[0];
    expect(firstMedia).toEqual({
      type: "image",
      provider: "drive",
      id: SAMPLE_DRIVE_ID,
      alt: "Drive screen",
    });
    const secondMedia = normalized.projects[0]?.media?.[1];
    expect(secondMedia).toEqual({
      type: "video",
      provider: "youtube",
      id: SAMPLE_YT_ID,
      title: "Demo video",
      caption: "Short demo",
    });
  });
});

describe("media-gallery scroll & swipe helpers", () => {
  it("computeScrollArrows hides both when content fits and toggles left/right cleanly during scroll", () => {
    expect(
      computeScrollArrows({ scrollLeft: 0, scrollWidth: 600, clientWidth: 600 }),
    ).toEqual({ canScrollLeft: false, canScrollRight: false });

    expect(
      computeScrollArrows({ scrollLeft: 0, scrollWidth: 1000, clientWidth: 600 }),
    ).toEqual({ canScrollLeft: false, canScrollRight: true });

    expect(
      computeScrollArrows({
        scrollLeft: 200,
        scrollWidth: 1000,
        clientWidth: 600,
      }),
    ).toEqual({ canScrollLeft: true, canScrollRight: true });

    expect(
      computeScrollArrows({
        scrollLeft: 400,
        scrollWidth: 1000,
        clientWidth: 600,
      }),
    ).toEqual({ canScrollLeft: true, canScrollRight: false });
  });

  it("detectSwipeDirection requires 50px horizontal delta and ignores mostly-vertical gestures", () => {
    expect(detectSwipeDirection(-60, 10)).toBe("left");
    expect(detectSwipeDirection(75, -20)).toBe("right");
    expect(detectSwipeDirection(-40, 5)).toBeNull();
    expect(detectSwipeDirection(49, 0)).toBeNull();
    expect(detectSwipeDirection(-80, 90)).toBeNull();
  });
});
