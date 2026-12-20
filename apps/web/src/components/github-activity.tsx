import type { GithubPublicResponse } from "@portfolio/shared";
import { GithubHeatmapScroll } from "@/components/github-heatmap-scroll";
import { Reveal } from "@/components/reveal";
import {
  HEATMAP_CELL_GAP,
  HEATMAP_CELL_PITCH,
  HEATMAP_CELL_SIZE,
  buildGrid,
  formatUtcDateLabel,
  levelColor,
} from "@/lib/github-heatmap";

interface GithubActivityProps {
  snapshot: GithubPublicResponse | null;
}

const LEFT_LABEL_WIDTH = 32;
const TOP_LABEL_HEIGHT = 18;
const LEGEND_LEVELS = [0, 1, 2, 3, 4] as const;

const DAY_AXIS_LABELS: ReadonlyArray<{ row: number; label: string }> = [
  { row: 1, label: "Mon" },
  { row: 3, label: "Wed" },
  { row: 5, label: "Fri" },
];

function sanitizeLanguageColor(color: string | undefined): string {
  if (!color) {
    return "#ECE8E1";
  }
  const trimmed = color.trim();
  return /^#[0-9a-fA-F]{3,8}$/.test(trimmed) ? trimmed : "#ECE8E1";
}

export function GithubActivity({ snapshot }: GithubActivityProps) {
  if (!snapshot) {
    return null;
  }

  const hasCalendarData = snapshot.calendar.weeks.length > 0;
  const pinnedRepos = snapshot.pinned.slice(0, 6);

  if (!hasCalendarData && pinnedRepos.length === 0) {
    return null;
  }

  const grid = buildGrid(snapshot.calendar, {
    leftOffset: LEFT_LABEL_WIDTH,
    topOffset: TOP_LABEL_HEIGHT,
  });

  const gridColumnsWidth = Math.max(
    HEATMAP_CELL_SIZE,
    grid.colCount * HEATMAP_CELL_PITCH - HEATMAP_CELL_GAP,
  );
  const svgWidth = LEFT_LABEL_WIDTH + gridColumnsWidth + 2;
  const svgHeight =
    TOP_LABEL_HEIGHT + 7 * HEATMAP_CELL_PITCH - HEATMAP_CELL_GAP + 2;

  const totalLabel =
    grid.totalContributions === 1
      ? "1 contribution in the last year"
      : `${grid.totalContributions.toLocaleString("en-US")} contributions in the last year`;

  return (
    <div aria-labelledby="github-activity-heading" className="space-y-6">
      <Reveal>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-3">
          <h3
            id="github-activity-heading"
            className="font-heading text-3xl font-bold uppercase tracking-wide text-text sm:text-4xl"
          >
            On GitHub
          </h3>
          {hasCalendarData && (
            <span className="font-mono text-xs uppercase tracking-widest text-muted">
              {totalLabel}
            </span>
          )}
        </div>
      </Reveal>

      {hasCalendarData && (
        <Reveal delay={0.04}>
          <div className="space-y-3 rounded-md border border-border bg-surface p-4 sm:p-5">
            <GithubHeatmapScroll>
              <svg
                role="img"
                aria-label={totalLabel}
                width={svgWidth}
                height={svgHeight}
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                className="block select-none"
              >
                {grid.months.map((month) => (
                  <text
                    key={`${month.label}-${month.col}`}
                    x={LEFT_LABEL_WIDTH + month.col * HEATMAP_CELL_PITCH}
                    y={11}
                    fill="#8A867F"
                    fontSize={10}
                    fontFamily="var(--font-mono), monospace"
                  >
                    {month.label}
                  </text>
                ))}

                {DAY_AXIS_LABELS.map((day) => (
                  <text
                    key={day.label}
                    x={0}
                    y={
                      TOP_LABEL_HEIGHT +
                      day.row * HEATMAP_CELL_PITCH +
                      HEATMAP_CELL_SIZE -
                      2
                    }
                    fill="#8A867F"
                    fontSize={9}
                    fontFamily="var(--font-mono), monospace"
                  >
                    {day.label}
                  </text>
                ))}

                {grid.cells.map((cell) => (
                  <rect
                    key={cell.date}
                    x={cell.x}
                    y={cell.y}
                    width={HEATMAP_CELL_SIZE}
                    height={HEATMAP_CELL_SIZE}
                    rx={2}
                    ry={2}
                    fill={cell.color}
                    stroke={cell.level === 0 ? "#26262A" : undefined}
                    strokeWidth={cell.level === 0 ? 1 : undefined}
                  >
                    <title>{cell.title}</title>
                  </rect>
                ))}
              </svg>
            </GithubHeatmapScroll>

            {grid.monthSummaries.length > 0 && (
              <p className="sr-only">
                Monthly contribution summary:{" "}
                {grid.monthSummaries
                  .map((m) => `${m.label}: ${m.count}`)
                  .join(", ")}
                .
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1 font-mono text-[11px] text-muted">
              <span>{totalLabel}</span>

              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span>Less</span>
                {LEGEND_LEVELS.map((lvl) => (
                  <span
                    key={lvl}
                    className="inline-block h-[11px] w-[11px] rounded-[2px]"
                    style={{
                      backgroundColor: levelColor(lvl),
                      border: lvl === 0 ? "1px solid #26262A" : undefined,
                    }}
                  />
                ))}
                <span>More</span>
              </div>
            </div>
          </div>
        </Reveal>
      )}

      {pinnedRepos.length > 0 && (
        <Reveal delay={0.08}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {pinnedRepos.map((repo) => (
              <a
                key={repo.nameWithOwner}
                href={repo.url}
                target="_blank"
                rel="noopener noreferrer"
                className="group flex flex-col justify-between gap-3 rounded-md border border-border bg-surface p-4 transition-colors hover:border-gold/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
              >
                <div className="space-y-1.5">
                  <span className="block font-heading text-lg font-bold tracking-wide text-text transition-colors group-hover:text-gold">
                    {repo.name}
                  </span>
                  {repo.description && (
                    <p className="line-clamp-3 text-xs leading-relaxed text-muted">
                      {repo.description}
                    </p>
                  )}
                </div>

                {(repo.primaryLanguage || repo.stargazerCount > 0) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-muted">
                    {repo.primaryLanguage && (
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor: sanitizeLanguageColor(
                              repo.primaryLanguage.color,
                            ),
                          }}
                        />
                        <span>{repo.primaryLanguage.name}</span>
                      </span>
                    )}
                    {repo.stargazerCount > 0 && (
                      <span>
                        &#9733; {repo.stargazerCount}
                      </span>
                    )}
                  </div>
                )}
              </a>
            ))}
          </div>
        </Reveal>
      )}

      <p className="font-mono text-[11px] text-muted">
        Data from GitHub, refreshed periodically. Last synced{" "}
        {formatUtcDateLabel(snapshot.syncedAt)}.
      </p>
    </div>
  );
}
