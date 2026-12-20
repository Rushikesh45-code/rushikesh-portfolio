import {
  GithubSnapshotSchema,
  type GithubContributionCalendar,
  type GithubErrorKind,
  type GithubPinnedRepo,
} from "@portfolio/shared";
import { z } from "zod";

const GITHUB_GRAPHQL_ENDPOINT = "https://api.github.com/graphql";
const GITHUB_TIMEOUT_MS = 10_000;
const MAX_DESCRIPTION_LENGTH = 200;

export const GITHUB_PROFILE_QUERY = `
query PortfolioGithubProfile($login: String!) {
  user(login: $login) {
    pinnedItems(first: 6, types: REPOSITORY) {
      nodes {
        ... on Repository {
          name
          nameWithOwner
          url
          description
          isPrivate
          stargazerCount
          primaryLanguage {
            name
            color
          }
        }
      }
    }
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
  }
}
`.trim();

export interface GithubSnapshotInput {
  username: string;
  pinned: GithubPinnedRepo[];
  calendar: GithubContributionCalendar;
}

export interface GithubClient {
  fetchProfileData(username: string): Promise<GithubSnapshotInput>;
}

export class GithubClientError extends Error {
  readonly kind: GithubErrorKind;
  readonly statusCode?: number;

  constructor(kind: GithubErrorKind, statusCode?: number) {
    super(`GitHub request failed (${kind})`);
    this.name = "GithubClientError";
    this.kind = kind;
    this.statusCode = statusCode;
  }
}

const RawContributionLevelSchema = z.enum([
  "NONE",
  "FIRST_QUARTILE",
  "SECOND_QUARTILE",
  "THIRD_QUARTILE",
  "FOURTH_QUARTILE",
]);

const LEVEL_MAP: Readonly<
  Record<z.infer<typeof RawContributionLevelSchema>, number>
> = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4,
};

const RawPinnedNodeSchema = z.object({
  name: z.string().min(1),
  nameWithOwner: z.string().min(1),
  url: z.string().min(1),
  description: z.string().nullable().optional(),
  isPrivate: z.boolean().optional(),
  stargazerCount: z.number().int().min(0),
  primaryLanguage: z
    .object({
      name: z.string().min(1),
      color: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

const RawContributionDaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  contributionCount: z.number().int().min(0),
  contributionLevel: RawContributionLevelSchema,
});

const RawGraphqlResponseSchema = z.object({
  data: z
    .object({
      user: z
        .object({
          pinnedItems: z.object({
            nodes: z.array(RawPinnedNodeSchema.nullable()).nullable(),
          }),
          contributionsCollection: z.object({
            contributionCalendar: z.object({
              totalContributions: z.number().int().min(0),
              weeks: z.array(
                z.object({
                  contributionDays: z.array(RawContributionDaySchema),
                }),
              ),
            }),
          }),
        })
        .nullable()
        .optional(),
    })
    .nullable()
    .optional(),
  errors: z
    .array(
      z.object({
        type: z.string().optional(),
        message: z.string().optional(),
      }),
    )
    .optional(),
});

const SnapshotInputSchema = GithubSnapshotSchema.omit({ syncedAt: true });

function trimDescription(value: string | null | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }
  return trimmed.slice(0, MAX_DESCRIPTION_LENGTH).trim() || undefined;
}

/**
 * Validates and transforms a GitHub GraphQL response payload into the
 * normalized portfolio snapshot shape, skipping private repositories and
 * trimming descriptions to 200 characters.
 */
export function parseGithubGraphqlResponse(
  rawJson: unknown,
  username: string,
): GithubSnapshotInput {
  const parsed = RawGraphqlResponseSchema.safeParse(rawJson);
  if (!parsed.success) {
    throw new GithubClientError("bad_response");
  }

  const gqlErrors = parsed.data.errors ?? [];
  if (gqlErrors.length > 0 && !parsed.data.data?.user) {
    const isNotFound = gqlErrors.some(
      (err) =>
        err.type === "NOT_FOUND" ||
        /could not resolve to a user/i.test(err.message ?? ""),
    );
    if (isNotFound) {
      throw new GithubClientError("not_found");
    }
    const isRateLimited = gqlErrors.some((err) => err.type === "RATE_LIMITED");
    if (isRateLimited) {
      throw new GithubClientError("rate_limited");
    }
    throw new GithubClientError("bad_response");
  }

  const user = parsed.data.data?.user;
  if (!user) {
    throw new GithubClientError("not_found");
  }

  const rawNodes = user.pinnedItems.nodes ?? [];
  const pinned: GithubPinnedRepo[] = [];
  for (const node of rawNodes) {
    if (!node || node.isPrivate === true) {
      continue;
    }
    const description = trimDescription(node.description);
    const primaryLanguage = node.primaryLanguage
      ? {
          name: node.primaryLanguage.name,
          ...(node.primaryLanguage.color?.trim()
            ? { color: node.primaryLanguage.color.trim() }
            : {}),
        }
      : undefined;

    pinned.push({
      name: node.name,
      nameWithOwner: node.nameWithOwner,
      url: node.url,
      ...(description !== undefined ? { description } : {}),
      ...(primaryLanguage !== undefined ? { primaryLanguage } : {}),
      stargazerCount: node.stargazerCount,
    });

    if (pinned.length >= 6) {
      break;
    }
  }

  const rawCalendar = user.contributionsCollection.contributionCalendar;
  const calendar: GithubContributionCalendar = {
    totalContributions: rawCalendar.totalContributions,
    weeks: rawCalendar.weeks.map((week) => ({
      days: week.contributionDays.map((day) => ({
        date: day.date,
        count: day.contributionCount,
        level: LEVEL_MAP[day.contributionLevel],
      })),
    })),
  };

  const validated = SnapshotInputSchema.safeParse({
    username,
    pinned,
    calendar,
  });
  if (!validated.success) {
    throw new GithubClientError("bad_response");
  }

  return validated.data;
}

export interface HttpGithubClientOptions {
  token: string;
  fetchImpl?: typeof fetch;
}

export class HttpGithubClient implements GithubClient {
  private readonly token: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: HttpGithubClientOptions) {
    this.token = options.token;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async fetchProfileData(username: string): Promise<GithubSnapshotInput> {
    let response: Response;
    try {
      response = await this.fetchImpl(GITHUB_GRAPHQL_ENDPOINT, {
        method: "POST",
        headers: {
          Authorization: `bearer ${this.token}`,
          "Content-Type": "application/json",
          "User-Agent": "portfolio-api",
        },
        body: JSON.stringify({
          query: GITHUB_PROFILE_QUERY,
          variables: { login: username },
        }),
        signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
      });
    } catch {
      throw new GithubClientError("network");
    }

    if (response.status === 401) {
      throw new GithubClientError("unauthorized", 401);
    }
    if (response.status === 403 || response.status === 429) {
      throw new GithubClientError("rate_limited", response.status);
    }
    if (response.status === 404) {
      throw new GithubClientError("not_found", 404);
    }
    if (!response.ok) {
      throw new GithubClientError("bad_response", response.status);
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch {
      throw new GithubClientError("bad_response", response.status);
    }

    return parseGithubGraphqlResponse(rawJson, username);
  }
}
