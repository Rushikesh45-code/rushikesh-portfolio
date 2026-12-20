import type { GithubPublicResponse } from "@portfolio/shared";
import { GithubHeatmap } from "@/components/github-heatmap";
import { Reveal } from "@/components/reveal";
import { formatUtcDateLabel } from "@/lib/github-heatmap";

interface GithubActivityProps {
  snapshot: GithubPublicResponse | null;
}

export function GithubActivity({ snapshot }: GithubActivityProps) {
  if (!snapshot || snapshot.calendar.weeks.length === 0) {
    return null;
  }

  const totalContributions = snapshot.calendar.totalContributions;
  const totalLabel =
    totalContributions === 1
      ? "1 contribution in the last year"
      : `${totalContributions.toLocaleString("en-US")} contributions in the last year`;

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
          <span className="font-mono text-xs uppercase tracking-widest text-muted">
            {totalLabel}
          </span>
        </div>
      </Reveal>

      <Reveal delay={0.04}>
        <GithubHeatmap calendar={snapshot.calendar} totalLabel={totalLabel} />
      </Reveal>

      <p className="font-mono text-[11px] text-muted">
        Data from GitHub, refreshed periodically. Last synced{" "}
        {formatUtcDateLabel(snapshot.syncedAt)}.
      </p>
    </div>
  );
}
