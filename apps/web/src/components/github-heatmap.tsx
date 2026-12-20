"use client";

import type { GithubContributionCalendar } from "@portfolio/shared";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from "react";
import {
  HEATMAP_CELL_GAP,
  HEATMAP_CELL_PITCH,
  HEATMAP_CELL_SIZE,
  HEATMAP_MAX_WEEKS,
  buildGrid,
  buildMonthButtons,
  clampTooltip,
  formatTooltip,
  levelColor,
  moveFocus,
  sumForMonth,
  type GridPosition,
  type HeatmapCell,
  type HeatmapGrid,
  type HeatmapMonthButton,
} from "@/lib/github-heatmap";
import "./github-heatmap.css";

interface GithubHeatmapProps {
  calendar: GithubContributionCalendar;
  totalLabel: string;
}

const WEEKDAY_ROWS = [0, 1, 2, 3, 4, 5, 6] as const;
const LEGEND_LEVELS = [0, 1, 2, 3, 4] as const;

const DAY_AXIS_LABELS: ReadonlyArray<{ row: number; label: string }> = [
  { row: 1, label: "Mon" },
  { row: 3, label: "Wed" },
  { row: 5, label: "Fri" },
];

interface TooltipTarget {
  cell: HeatmapCell;
  element: HTMLButtonElement;
}

interface HeatmapGridMatrixProps {
  grid: HeatmapGrid;
  colIndices: readonly number[];
  cellMatrix: Map<string, HeatmapCell>;
  focusedPos: GridPosition;
  selectedDate: string | null;
  selectedMonthKey: string | null;
  focusedCellDate: string | null;
  onCellClick: (cell: HeatmapCell, element: HTMLButtonElement) => void;
  onCellPointerDown: (event: PointerEvent<HTMLButtonElement>) => void;
  onCellFocus: (cell: HeatmapCell, element: HTMLButtonElement) => void;
  onCellBlur: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
}

const HeatmapGridMatrix = memo(function HeatmapGridMatrix({
  colIndices,
  cellMatrix,
  focusedPos,
  selectedDate,
  selectedMonthKey,
  focusedCellDate,
  onCellClick,
  onCellPointerDown,
  onCellFocus,
  onCellBlur,
  onKeyDown,
}: HeatmapGridMatrixProps) {
  return (
    <div className="flex flex-col gap-[3px]" onKeyDown={onKeyDown}>
      {WEEKDAY_ROWS.map((row) => (
        <div key={row} role="row" className="flex items-center gap-[3px]">
          {colIndices.map((col) => {
            const cell = cellMatrix.get(`${col}-${row}`);
            if (!cell) {
              return (
                <span
                  key={`empty-${col}-${row}`}
                  aria-hidden="true"
                  className="inline-block h-[11px] w-[11px] shrink-0"
                />
              );
            }

            const isRovingStop =
              col === focusedPos.col && row === focusedPos.row;
            const isSelected = selectedDate === cell.date;
            const isFocused = focusedCellDate === cell.date;
            const isMonthDimmed =
              selectedMonthKey !== null && cell.monthKey !== selectedMonthKey;

            return (
              <button
                key={cell.date}
                type="button"
                role="gridcell"
                aria-label={formatTooltip(cell)}
                aria-selected={isSelected}
                tabIndex={isRovingStop ? 0 : -1}
                data-col={col}
                data-row={row}
                data-date={cell.date}
                data-level={cell.level}
                data-selected={isSelected ? "true" : undefined}
                data-focused={isFocused ? "true" : undefined}
                data-month-dimmed={isMonthDimmed ? "true" : undefined}
                onPointerDown={onCellPointerDown}
                onClick={(event) => onCellClick(cell, event.currentTarget)}
                onFocus={(event) => onCellFocus(cell, event.currentTarget)}
                onBlur={onCellBlur}
                className="gh-cell"
                style={{ backgroundColor: cell.color }}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
});

export function GithubHeatmap({ calendar, totalLabel }: GithubHeatmapProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const lastPointerTypeRef = useRef<string>("mouse");

  const weeks = useMemo(
    () => calendar.weeks.slice(-HEATMAP_MAX_WEEKS),
    [calendar.weeks],
  );
  const grid = useMemo(() => buildGrid(calendar), [calendar]);
  const monthButtons = useMemo(() => buildMonthButtons(weeks), [weeks]);

  const { cellByDate, cellMatrix, colIndices, initialFocusPos } = useMemo(() => {
    const byDate = new Map<string, HeatmapCell>();
    const byCoord = new Map<string, HeatmapCell>();
    let lastCell: HeatmapCell | undefined;

    for (const cell of grid.cells) {
      byDate.set(cell.date, cell);
      byCoord.set(`${cell.col}-${cell.row}`, cell);
      lastCell = cell;
    }

    const cols = Array.from({ length: grid.colCount }, (_, i) => i);
    const startPos: GridPosition = lastCell
      ? { col: lastCell.col, row: lastCell.row }
      : { col: 0, row: 0 };

    return {
      cellByDate: byDate,
      cellMatrix: byCoord,
      colIndices: cols,
      initialFocusPos: startPos,
    };
  }, [grid]);

  const [focusedPos, setFocusedPos] = useState<GridPosition>(initialFocusPos);
  const [focusedCellDate, setFocusedCellDate] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedMonth, setSelectedMonth] = useState<{
    button: HeatmapMonthButton;
    sum: number;
  } | null>(null);

  const [lockedLevel, setLockedLevel] = useState<number | null>(null);
  const [previewLevel, setPreviewLevel] = useState<number | null>(null);

  const [hoverTarget, setHoverTarget] = useState<TooltipTarget | null>(null);
  const [focusTarget, setFocusTarget] = useState<TooltipTarget | null>(null);
  const [touchTarget, setTouchTarget] = useState<TooltipTarget | null>(null);
  const [tooltipCoords, setTooltipCoords] = useState<{
    left: number;
    top: number;
  } | null>(null);

  // Keep roving tab stop valid if calendar props ever change.
  useEffect(() => {
    setFocusedPos(initialFocusPos);
  }, [initialFocusPos]);

  // Start scrolled to the rightmost (latest) weeks on narrow viewports.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollWidth > el.clientWidth) {
      el.scrollLeft = el.scrollWidth;
    }
  }, [grid.colCount]);

  // Clicking/tapping outside the heatmap card clears cell selection.
  useEffect(() => {
    if (!selectedDate && !selectedMonth) {
      return undefined;
    }

    const handlePointerDownOutside = (event: globalThis.PointerEvent) => {
      const target = event.target as Node | null;
      if (cardRef.current && target && !cardRef.current.contains(target)) {
        setSelectedDate(null);
        setSelectedMonth(null);
        setTouchTarget(null);
      }
    };

    document.addEventListener("pointerdown", handlePointerDownOutside);
    return () =>
      document.removeEventListener("pointerdown", handlePointerDownOutside);
  }, [selectedDate, selectedMonth]);

  const activeTooltip = hoverTarget ?? focusTarget ?? touchTarget;

  const repositionTooltip = useCallback(() => {
    const cardEl = cardRef.current;
    const tipEl = tooltipRef.current;
    if (!cardEl || !activeTooltip) {
      setTooltipCoords(null);
      return;
    }

    const containerRect = cardEl.getBoundingClientRect();
    const anchorRect = activeTooltip.element.getBoundingClientRect();
    const tooltipSize = {
      width: tipEl?.offsetWidth ?? 210,
      height: tipEl?.offsetHeight ?? 28,
    };

    const pos = clampTooltip(anchorRect, tooltipSize, containerRect);
    setTooltipCoords({
      left: pos.left - containerRect.left,
      top: pos.top - containerRect.top,
    });
  }, [activeTooltip]);

  useLayoutEffect(() => {
    repositionTooltip();
  }, [repositionTooltip]);

  // Recompute tooltip position when scrolling horizontally or resizing.
  useEffect(() => {
    if (!activeTooltip) {
      return undefined;
    }

    const scrollEl = scrollRef.current;
    const handleUpdate = () => repositionTooltip();

    scrollEl?.addEventListener("scroll", handleUpdate, { passive: true });
    window.addEventListener("resize", handleUpdate, { passive: true });

    return () => {
      scrollEl?.removeEventListener("scroll", handleUpdate);
      window.removeEventListener("resize", handleUpdate);
    };
  }, [activeTooltip, repositionTooltip]);

  const handleGridMouseMove = useCallback(
    (event: MouseEvent<HTMLDivElement>) => {
      if (lastPointerTypeRef.current === "touch") {
        return;
      }
      const target = event.target as HTMLElement | null;
      const cellEl = target?.closest<HTMLButtonElement>("button[data-date]");
      const date = cellEl?.dataset.date;
      if (!cellEl || !date) {
        setHoverTarget((prev) => (prev === null ? null : null));
        return;
      }
      setHoverTarget((prev) => {
        if (prev && prev.cell.date === date && prev.element === cellEl) {
          return prev;
        }
        const cell = cellByDate.get(date);
        return cell ? { cell, element: cellEl } : null;
      });
    },
    [cellByDate],
  );

  const handleGridMouseLeave = useCallback(() => {
    setHoverTarget(null);
  }, []);

  const handleCellPointerDown = useCallback(
    (event: PointerEvent<HTMLButtonElement>) => {
      lastPointerTypeRef.current = event.pointerType;
    },
    [],
  );

  const handleCellClick = useCallback(
    (cell: HeatmapCell, element: HTMLButtonElement) => {
      setFocusedPos({ col: cell.col, row: cell.row });
      setSelectedMonth(null);

      const isTouch =
        lastPointerTypeRef.current === "touch" ||
        (window.matchMedia?.("(hover: none)")?.matches ?? false);

      setSelectedDate((prev) => {
        const next = prev === cell.date ? null : cell.date;
        if (next && isTouch) {
          setTouchTarget({ cell, element });
        } else {
          setTouchTarget(null);
        }
        return next;
      });
    },
    [],
  );

  const handleCellFocus = useCallback(
    (cell: HeatmapCell, element: HTMLButtonElement) => {
      setFocusedPos({ col: cell.col, row: cell.row });
      setFocusedCellDate(cell.date);
      setFocusTarget({ cell, element });
    },
    [],
  );

  const handleCellBlur = useCallback(() => {
    setFocusedCellDate(null);
    setFocusTarget(null);
  }, []);

  const handleGridKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setSelectedDate(null);
        setSelectedMonth(null);
        setLockedLevel(null);
        setTouchTarget(null);
        setHoverTarget(null);
        setFocusTarget(null);
        return;
      }

      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        const cell = cellMatrix.get(`${focusedPos.col}-${focusedPos.row}`);
        if (!cell) return;
        setSelectedMonth(null);
        setSelectedDate((prev) => (prev === cell.date ? null : cell.date));
        return;
      }

      const nextPos = moveFocus(grid, focusedPos, event.key);
      if (
        nextPos.col !== focusedPos.col ||
        nextPos.row !== focusedPos.row
      ) {
        event.preventDefault();
        setFocusedPos(nextPos);
        const targetEl = gridRef.current?.querySelector<HTMLButtonElement>(
          `button[data-col="${nextPos.col}"][data-row="${nextPos.row}"]`,
        );
        if (targetEl) {
          targetEl.focus({ preventScroll: true });
          targetEl.scrollIntoView({ block: "nearest", inline: "nearest" });
        }
      }
    },
    [cellMatrix, focusedPos, grid],
  );

  const handleMonthClick = useCallback(
    (button: HeatmapMonthButton) => {
      setSelectedDate(null);
      setTouchTarget(null);
      setSelectedMonth((prev) => {
        if (prev?.button.monthKey === button.monthKey) {
          return null;
        }
        return {
          button,
          sum: sumForMonth(weeks, button.year, button.month),
        };
      });
    },
    [weeks],
  );

  const effectiveFilterLevel = previewLevel ?? lockedLevel;
  const gridPixelWidth = Math.max(
    HEATMAP_CELL_SIZE,
    grid.colCount * HEATMAP_CELL_PITCH - HEATMAP_CELL_GAP,
  );
  const selectedCell = selectedDate ? cellByDate.get(selectedDate) ?? null : null;

  return (
    <div
      ref={cardRef}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setSelectedDate(null);
          setSelectedMonth(null);
          setLockedLevel(null);
          setTouchTarget(null);
          setHoverTarget(null);
          setFocusTarget(null);
        }
      }}
      className="relative space-y-3 rounded-md border border-border bg-surface p-4 sm:p-5"
    >
      {activeTooltip && (
        <div
          ref={tooltipRef}
          role="tooltip"
          style={{
            left: tooltipCoords ? `${tooltipCoords.left}px` : 0,
            top: tooltipCoords ? `${tooltipCoords.top}px` : 0,
            opacity: tooltipCoords ? 1 : 0,
          }}
          className="gh-tooltip pointer-events-none absolute z-20 whitespace-nowrap rounded-sm border border-gold/50 bg-bg/95 px-2.5 py-1 font-mono text-[11px] text-text shadow-lg"
        >
          {formatTooltip(activeTooltip.cell)}
        </div>
      )}

      <div className="flex items-start gap-2">
        <div
          aria-hidden="true"
          className="flex w-7 shrink-0 flex-col gap-[3px] pt-[22px] font-mono text-[9px] leading-[11px] text-muted select-none"
        >
          {WEEKDAY_ROWS.map((row) => {
            const labelEntry = DAY_AXIS_LABELS.find((d) => d.row === row);
            return (
              <span key={row} className="block h-[11px]">
                {labelEntry ? labelEntry.label : ""}
              </span>
            );
          })}
        </div>

        <div
          ref={scrollRef}
          className="modal-scrollbar min-w-0 flex-1 overflow-x-auto pb-2"
        >
          <div
            className="p-1"
            style={{ width: `${gridPixelWidth + 8}px` }}
          >
            <div
              className="relative mb-[3px] h-[15px]"
              style={{ width: `${gridPixelWidth}px` }}
            >
              {monthButtons.map((month) => {
                const isActive =
                  selectedMonth?.button.monthKey === month.monthKey;
                return (
                  <button
                    key={month.monthKey}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => handleMonthClick(month)}
                    style={{ left: `${month.col * HEATMAP_CELL_PITCH}px` }}
                    className={`absolute top-0 cursor-pointer rounded-xs px-0.5 font-mono text-[10px] leading-[14px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold motion-reduce:transition-none ${
                      isActive ? "text-gold" : "text-muted hover:text-text"
                    }`}
                  >
                    {month.label}
                  </button>
                );
              })}
            </div>

            <div
              ref={gridRef}
              role="grid"
              aria-label={totalLabel}
              data-filter-level={
                effectiveFilterLevel !== null
                  ? String(effectiveFilterLevel)
                  : undefined
              }
              onMouseMove={handleGridMouseMove}
              onMouseLeave={handleGridMouseLeave}
              className="gh-grid"
            >
              <HeatmapGridMatrix
                grid={grid}
                colIndices={colIndices}
                cellMatrix={cellMatrix}
                focusedPos={focusedPos}
                selectedDate={selectedDate}
                selectedMonthKey={selectedMonth?.button.monthKey ?? null}
                focusedCellDate={focusedCellDate}
                onCellClick={handleCellClick}
                onCellPointerDown={handleCellPointerDown}
                onCellFocus={handleCellFocus}
                onCellBlur={handleCellBlur}
                onKeyDown={handleGridKeyDown}
              />
            </div>
          </div>
        </div>
      </div>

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

        <div
          className="flex items-center gap-1.5"
          role="group"
          aria-label="Filter by contribution level"
        >
          <span>Less</span>
          {LEGEND_LEVELS.map((lvl) => {
            const isPressed = lockedLevel === lvl;
            return (
              <button
                key={lvl}
                type="button"
                aria-pressed={isPressed}
                aria-label={`Filter by contribution level ${lvl}`}
                onClick={() =>
                  setLockedLevel((prev) => (prev === lvl ? null : lvl))
                }
                onMouseEnter={() => setPreviewLevel(lvl)}
                onMouseLeave={() => setPreviewLevel(null)}
                onFocus={() => setPreviewLevel(lvl)}
                onBlur={() => setPreviewLevel(null)}
                className={`h-[11px] w-[11px] cursor-pointer rounded-[2px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-1 focus-visible:ring-offset-surface ${
                  isPressed
                    ? "ring-1.5 ring-gold ring-offset-1 ring-offset-surface"
                    : ""
                }`}
                style={{
                  backgroundColor: levelColor(lvl),
                  border: lvl === 0 ? "1px solid #26262A" : undefined,
                }}
              />
            );
          })}
          <span>More</span>
        </div>
      </div>

      {(selectedCell || selectedMonth) && (
        <div
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 font-mono text-xs text-text"
        >
          {selectedCell ? (
            <span>Selected: {formatTooltip(selectedCell)}</span>
          ) : selectedMonth ? (
            <span>
              {selectedMonth.button.label} {selectedMonth.button.year}:{" "}
              {selectedMonth.sum === 1
                ? "1 contribution"
                : `${selectedMonth.sum} contributions`}
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => {
              setSelectedDate(null);
              setSelectedMonth(null);
              setTouchTarget(null);
            }}
            className="cursor-pointer rounded-sm border border-border bg-bg px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted hover:border-gold/60 hover:text-gold focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
}
