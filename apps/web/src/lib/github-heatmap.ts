import type {
  GithubContributionCalendar,
  GithubContributionWeek,
} from "@portfolio/shared";

export const HEATMAP_CELL_SIZE = 11;
export const HEATMAP_CELL_GAP = 3;
export const HEATMAP_CELL_PITCH = HEATMAP_CELL_SIZE + HEATMAP_CELL_GAP;
export const HEATMAP_MAX_WEEKS = 53;

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const DAY_SHORT_NAMES = [
  "Sun",
  "Mon",
  "Tue",
  "Wed",
  "Thu",
  "Fri",
  "Sat",
] as const;

// Original palette ramp: surface (#151517) -> dark reds -> racing red (#E8352B) -> gold (#D9A441).
const LEVEL_COLORS = [
  "#151517",
  "#5C1714",
  "#9E221B",
  "#E8352B",
  "#D9A441",
] as const;

export interface HeatmapCell {
  date: string;
  count: number;
  level: number;
  col: number;
  row: number;
  x: number;
  y: number;
  color: string;
  title: string;
}

export interface HeatmapMonthLabel {
  col: number;
  label: string;
}

export interface HeatmapMonthSummary {
  monthKey: string;
  label: string;
  count: number;
}

export interface HeatmapGrid {
  colCount: number;
  totalContributions: number;
  cells: HeatmapCell[];
  months: HeatmapMonthLabel[];
  monthSummaries: HeatmapMonthSummary[];
}

export function levelColor(level: number): string {
  const clamped = Math.max(0, Math.min(4, Math.trunc(level)));
  return LEVEL_COLORS[clamped] ?? LEVEL_COLORS[0];
}

function parseIsoUtcDate(isoDate: string): Date | null {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match?.[1] || !match[2] || !match[3]) {
    return null;
  }
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, monthIndex, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== monthIndex ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

/**
 * Formats a YYYY-MM-DD date in UTC (e.g. "Mon 14 Dec 2026").
 */
export function formatDay(isoDate: string): string {
  const parsed = parseIsoUtcDate(isoDate);
  if (!parsed) {
    return isoDate;
  }
  const dayName = DAY_SHORT_NAMES[parsed.getUTCDay()] ?? "";
  const monthName = MONTH_SHORT_NAMES[parsed.getUTCMonth()] ?? "";
  return `${dayName} ${parsed.getUTCDate()} ${monthName} ${parsed.getUTCFullYear()}`;
}

export function formatCellTitle(count: number, isoDate: string): string {
  const label = count === 1 ? "1 contribution" : `${count} contributions`;
  return `${label} on ${formatDay(isoDate)}`;
}

export function formatUtcDateLabel(isoTimestamp: string): string {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return isoTimestamp;
  }
  const monthName = MONTH_SHORT_NAMES[date.getUTCMonth()] ?? "";
  return `${date.getUTCDate()} ${monthName} ${date.getUTCFullYear()}`;
}

/**
 * Computes non-overlapping month labels aligned to week columns.
 */
export function monthLabels(
  weeks: readonly GithubContributionWeek[],
): HeatmapMonthLabel[] {
  const sliced = weeks.slice(-HEATMAP_MAX_WEEKS);
  const labels: HeatmapMonthLabel[] = [];
  let prevMonthKey = "";
  let lastPlacedCol = -10;

  for (let col = 0; col < sliced.length; col++) {
    const week = sliced[col];
    const firstDay = week?.days[0];
    if (!firstDay) {
      continue;
    }

    const parsed = parseIsoUtcDate(firstDay.date);
    if (!parsed) {
      continue;
    }

    const monthKey = `${parsed.getUTCFullYear()}-${parsed.getUTCMonth()}`;
    if (monthKey === prevMonthKey) {
      continue;
    }
    prevMonthKey = monthKey;

    if (col - lastPlacedCol < 2) {
      continue;
    }

    const label = MONTH_SHORT_NAMES[parsed.getUTCMonth()];
    if (!label) {
      continue;
    }

    // Skip label on the final column if only 1 column wide so it won't clip.
    if (col === sliced.length - 1 && sliced.length > 2) {
      continue;
    }

    labels.push({ col, label });
    lastPlacedCol = col;
  }

  return labels;
}

/**
 * Builds deterministic SVG cells, month labels, and screen-reader monthly totals
 * from a GitHub contribution calendar.
 */
export function buildGrid(
  calendar: GithubContributionCalendar,
  options: { leftOffset?: number; topOffset?: number } = {},
): HeatmapGrid {
  const leftOffset = options.leftOffset ?? 0;
  const topOffset = options.topOffset ?? 0;
  const weeks = calendar.weeks.slice(-HEATMAP_MAX_WEEKS);

  const cells: HeatmapCell[] = [];
  const monthTotalMap = new Map<string, HeatmapMonthSummary>();

  for (let col = 0; col < weeks.length; col++) {
    const week = weeks[col];
    if (!week) continue;

    for (let dayIdx = 0; dayIdx < week.days.length; dayIdx++) {
      const day = week.days[dayIdx];
      if (!day) continue;

      const parsed = parseIsoUtcDate(day.date);
      const row = parsed ? parsed.getUTCDay() : Math.min(6, Math.max(0, dayIdx));
      const color = levelColor(day.level);

      cells.push({
        date: day.date,
        count: day.count,
        level: day.level,
        col,
        row,
        x: leftOffset + col * HEATMAP_CELL_PITCH,
        y: topOffset + row * HEATMAP_CELL_PITCH,
        color,
        title: formatCellTitle(day.count, day.date),
      });

      if (parsed) {
        const year = parsed.getUTCFullYear();
        const month = parsed.getUTCMonth();
        const key = `${year}-${String(month + 1).padStart(2, "0")}`;
        const label = `${MONTH_SHORT_NAMES[month] ?? ""} ${year}`;
        const existing = monthTotalMap.get(key);
        if (existing) {
          existing.count += day.count;
        } else {
          monthTotalMap.set(key, { monthKey: key, label, count: day.count });
        }
      }
    }
  }

  return {
    colCount: weeks.length,
    totalContributions: calendar.totalContributions,
    cells,
    months: monthLabels(weeks),
    monthSummaries: Array.from(monthTotalMap.values()),
  };
}
