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
  monthKey: string;
}

export interface HeatmapMonthLabel {
  col: number;
  label: string;
}

export interface HeatmapMonthButton {
  col: number;
  label: string;
  year: number;
  month: number;
  monthKey: string;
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

export interface GridPosition {
  col: number;
  row: number;
}

export interface TooltipRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface TooltipSize {
  width: number;
  height: number;
}

export interface ClampedTooltipPosition {
  left: number;
  top: number;
  placement: "top" | "bottom";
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

/**
 * Formats a YYYY-MM-DD date in UTC with a comma after weekday (e.g. "Mon, 14 Dec 2026").
 */
export function formatTooltipDate(isoDate: string): string {
  const parsed = parseIsoUtcDate(isoDate);
  if (!parsed) {
    return isoDate;
  }
  const dayName = DAY_SHORT_NAMES[parsed.getUTCDay()] ?? "";
  const monthName = MONTH_SHORT_NAMES[parsed.getUTCMonth()] ?? "";
  return `${dayName}, ${parsed.getUTCDate()} ${monthName} ${parsed.getUTCFullYear()}`;
}

/**
 * Formats accessible/tooltip wording for a single contribution day in UTC.
 */
export function formatTooltip(day: { date: string; count: number }): string {
  const countText =
    day.count <= 0
      ? "No contributions"
      : day.count === 1
        ? "1 contribution"
        : `${day.count} contributions`;
  return `${countText} on ${formatTooltipDate(day.date)}`;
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
  return buildMonthButtons(weeks).map(({ col, label }) => ({ col, label }));
}

/**
 * Computes non-overlapping interactive month buttons aligned to week columns.
 */
export function buildMonthButtons(
  weeks: readonly GithubContributionWeek[],
): HeatmapMonthButton[] {
  const sliced = weeks.slice(-HEATMAP_MAX_WEEKS);
  const buttons: HeatmapMonthButton[] = [];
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

    const year = parsed.getUTCFullYear();
    const monthIndex = parsed.getUTCMonth();
    const month = monthIndex + 1;
    const monthKey = `${year}-${String(month).padStart(2, "0")}`;
    if (monthKey === prevMonthKey) {
      continue;
    }
    prevMonthKey = monthKey;

    if (col - lastPlacedCol < 2) {
      continue;
    }

    const label = MONTH_SHORT_NAMES[monthIndex];
    if (!label) {
      continue;
    }

    // Skip label on the final column if only 1 column wide so it won't clip.
    if (col === sliced.length - 1 && sliced.length > 2) {
      continue;
    }

    buttons.push({ col, label, year, month, monthKey });
    lastPlacedCol = col;
  }

  return buttons;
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
      const monthKey = parsed
        ? `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, "0")}`
        : "";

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
        monthKey,
      });

      if (parsed) {
        const year = parsed.getUTCFullYear();
        const month = parsed.getUTCMonth();
        const label = `${MONTH_SHORT_NAMES[month] ?? ""} ${year}`;
        const existing = monthTotalMap.get(monthKey);
        if (existing) {
          existing.count += day.count;
        } else {
          monthTotalMap.set(monthKey, { monthKey, label, count: day.count });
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

/**
 * Computes the direct sum of contributions for a given UTC year and 1-based month (1..12).
 */
export function sumForMonth(
  weeks: readonly GithubContributionWeek[],
  year: number,
  month: number,
): number {
  let sum = 0;
  for (const week of weeks) {
    for (const day of week.days) {
      const parsed = parseIsoUtcDate(day.date);
      if (!parsed) continue;
      if (
        parsed.getUTCFullYear() === year &&
        parsed.getUTCMonth() + 1 === month
      ) {
        sum += day.count;
      }
    }
  }
  return sum;
}

function findCellInColumn(
  colCells: readonly HeatmapCell[],
  targetRow: number,
): HeatmapCell | undefined {
  if (colCells.length === 0) {
    return undefined;
  }
  let best = colCells[0];
  let bestDist = best ? Math.abs(best.row - targetRow) : Number.POSITIVE_INFINITY;
  for (const candidate of colCells) {
    const dist = Math.abs(candidate.row - targetRow);
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }
  return best;
}

/**
 * Computes the next keyboard-focused grid position while clamping at edges and
 * handling partial first/last weeks and sparse columns.
 */
export function moveFocus(
  grid: HeatmapGrid,
  position: GridPosition,
  key: string,
): GridPosition {
  if (grid.cells.length === 0) {
    return position;
  }

  const byCol = new Map<number, HeatmapCell[]>();
  const nonEmptyColsSet = new Set<number>();

  for (const cell of grid.cells) {
    const list = byCol.get(cell.col);
    if (list) {
      list.push(cell);
    } else {
      byCol.set(cell.col, [cell]);
      nonEmptyColsSet.add(cell.col);
    }
  }

  const nonEmptyCols = Array.from(nonEmptyColsSet).sort((a, b) => a - b);
  if (nonEmptyCols.length === 0) {
    return position;
  }

  for (const list of byCol.values()) {
    list.sort((a, b) => a.row - b.row);
  }

  // Snap current position to an existing cell if position was out of sync.
  const currentColCells = byCol.get(position.col);
  const exactCurrent = currentColCells?.find((c) => c.row === position.row);
  const currentCell =
    exactCurrent ??
    (currentColCells
      ? findCellInColumn(currentColCells, position.row)
      : grid.cells[0]);
  if (!currentCell) {
    return position;
  }

  const curColIdx = nonEmptyCols.indexOf(currentCell.col);
  const curColList = byCol.get(currentCell.col) ?? [currentCell];

  const moveToCol = (targetColIndexInList: number): GridPosition => {
    const clampedIdx = Math.max(
      0,
      Math.min(nonEmptyCols.length - 1, targetColIndexInList),
    );
    const targetCol = nonEmptyCols[clampedIdx];
    if (targetCol === undefined) {
      return { col: currentCell.col, row: currentCell.row };
    }
    const targetList = byCol.get(targetCol) ?? [];
    const target = findCellInColumn(targetList, currentCell.row);
    return target
      ? { col: target.col, row: target.row }
      : { col: currentCell.col, row: currentCell.row };
  };

  switch (key) {
    case "ArrowLeft":
      return curColIdx > 0
        ? moveToCol(curColIdx - 1)
        : { col: currentCell.col, row: currentCell.row };

    case "ArrowRight":
      return curColIdx < nonEmptyCols.length - 1
        ? moveToCol(curColIdx + 1)
        : { col: currentCell.col, row: currentCell.row };

    case "ArrowUp": {
      const idx = curColList.findIndex((c) => c.row === currentCell.row);
      const prev = idx > 0 ? curColList[idx - 1] : undefined;
      return prev
        ? { col: prev.col, row: prev.row }
        : { col: currentCell.col, row: currentCell.row };
    }

    case "ArrowDown": {
      const idx = curColList.findIndex((c) => c.row === currentCell.row);
      const next =
        idx >= 0 && idx < curColList.length - 1 ? curColList[idx + 1] : undefined;
      return next
        ? { col: next.col, row: next.row }
        : { col: currentCell.col, row: currentCell.row };
    }

    case "Home": {
      const firstInWeek = curColList[0];
      return firstInWeek
        ? { col: firstInWeek.col, row: firstInWeek.row }
        : { col: currentCell.col, row: currentCell.row };
    }

    case "End": {
      const lastInWeek = curColList[curColList.length - 1];
      return lastInWeek
        ? { col: lastInWeek.col, row: lastInWeek.row }
        : { col: currentCell.col, row: currentCell.row };
    }

    case "PageUp": {
      const desiredCol = currentCell.col - 4;
      let targetIdx = 0;
      for (let i = 0; i < nonEmptyCols.length; i++) {
        const c = nonEmptyCols[i];
        if (c !== undefined && c <= desiredCol) {
          targetIdx = i;
        }
      }
      return moveToCol(targetIdx);
    }

    case "PageDown": {
      const desiredCol = currentCell.col + 4;
      let targetIdx = nonEmptyCols.length - 1;
      for (let i = nonEmptyCols.length - 1; i >= 0; i--) {
        const c = nonEmptyCols[i];
        if (c !== undefined && c >= desiredCol) {
          targetIdx = i;
        }
      }
      return moveToCol(targetIdx);
    }

    default:
      return position;
  }
}

/**
 * Places a tooltip centered above the anchor cell, flipping below if there is
 * not enough vertical space above, and clamping inside containerRect.
 */
export function clampTooltip(
  anchorRect: TooltipRect,
  tooltipSize: TooltipSize,
  containerRect: TooltipRect,
): ClampedTooltipPosition {
  const edgePadding = 4;
  const verticalGap = 8;

  const anchorCenterX = anchorRect.left + anchorRect.width / 2;
  const rawLeft = anchorCenterX - tooltipSize.width / 2;
  const minLeft = containerRect.left + edgePadding;
  const maxLeft = containerRect.left + containerRect.width - tooltipSize.width - edgePadding;

  const left =
    maxLeft <= minLeft
      ? containerRect.left
      : Math.max(minLeft, Math.min(maxLeft, rawLeft));

  const minTop = containerRect.top + edgePadding;
  const maxTop = Math.max(
    minTop,
    containerRect.top + containerRect.height - tooltipSize.height - edgePadding,
  );

  const topAbove = anchorRect.top - tooltipSize.height - verticalGap;
  if (topAbove >= minTop) {
    return {
      left,
      top: Math.min(maxTop, topAbove),
      placement: "top",
    };
  }

  const topBelow = anchorRect.top + anchorRect.height + verticalGap;
  return {
    left,
    top: Math.max(minTop, Math.min(maxTop, topBelow)),
    placement: "bottom",
  };
}
