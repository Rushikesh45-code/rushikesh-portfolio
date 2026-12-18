"use client";

import type { EducationClimbItem, EducationEntry } from "@portfolio/shared";
import {
  AnimatePresence,
  motion,
  useInView,
  useReducedMotion,
} from "framer-motion";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Reveal } from "@/components/reveal";
import {
  buildMountainGeometry,
  MOUNTAIN_X0,
  MOUNTAIN_X1,
  type CheckpointId,
  type MountainPoint,
} from "@/lib/mountain";

interface EducationClimbProps {
  education: EducationEntry[];
  climb: EducationClimbItem[];
}

interface MetaLine {
  text: string;
  gold?: boolean;
}

interface CheckpointData {
  id: CheckpointId;
  level: "base" | "mid" | "summit";
  label: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  body?: string;
  tags?: string[];
  meta?: MetaLine[];
}

const ROUTE_ORDER: readonly CheckpointId[] = [
  "foundations",
  "backend",
  "mid",
  "curiosity",
];

function buildCheckpoints(
  education: EducationEntry[],
  climb: EducationClimbItem[],
): CheckpointData[] {
  const climbById = new Map(climb.map((item) => [item.id, item]));
  const primaryEdu = education[0];
  const checkpoints: CheckpointData[] = [];

  for (const id of ROUTE_ORDER) {
    if (id === "mid") {
      if (!primaryEdu) continue;
      const title = primaryEdu.field
        ? `${primaryEdu.degree}, ${primaryEdu.field}`
        : primaryEdu.degree;
      const graduationYear =
        primaryEdu.expectedGraduation ?? primaryEdu.expectedYear;
      const meta: MetaLine[] = [];
      if (graduationYear) {
        meta.push({ text: `Expected graduation: ${graduationYear}` });
      }
      if (primaryEdu.cgpa) {
        meta.push({ text: `Current CGPA: ${primaryEdu.cgpa}`, gold: true });
      }
      checkpoints.push({
        id: "mid",
        level: "mid",
        label: "B.Tech",
        eyebrow: "Mid / Formal education",
        title,
        subtitle: primaryEdu.institution,
        meta: meta.length > 0 ? meta : undefined,
      });
      continue;
    }

    const item = climbById.get(id);
    if (!item) continue;
    checkpoints.push({
      id,
      level: item.level,
      label: item.label,
      eyebrow: item.eyebrow,
      title: item.title,
      subtitle: item.subtitle,
      body: item.body,
      tags: item.tags,
    });
  }

  return checkpoints;
}

function findNearestPathLength(
  path: SVGPathElement,
  target: MountainPoint,
): number {
  const total = path.getTotalLength();
  if (total <= 0) return 0;

  let bestLen = 0;
  let bestDist = Infinity;
  const step = Math.max(1, total / 240);

  for (let len = 0; len <= total; len += step) {
    const pt = path.getPointAtLength(len);
    const dist = (pt.x - target.x) ** 2 + (pt.y - target.y) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      bestLen = len;
    }
  }

  const start = Math.max(0, bestLen - step);
  const end = Math.min(total, bestLen + step);
  for (let len = start; len <= end; len += 0.25) {
    const pt = path.getPointAtLength(len);
    const dist = (pt.x - target.x) ** 2 + (pt.y - target.y) ** 2;
    if (dist < bestDist) {
      bestDist = dist;
      bestLen = len;
    }
  }

  return bestLen;
}

function getLabelPlacement(id: CheckpointId, pt: MountainPoint) {
  switch (id) {
    case "foundations":
      return { x: pt.x, y: pt.y - 14, textAnchor: "middle" as const };
    case "backend":
      return { x: pt.x - 16, y: pt.y + 4, textAnchor: "end" as const };
    case "mid":
    case "curiosity":
      return { x: pt.x + 16, y: pt.y + 4, textAnchor: "start" as const };
  }
}

export function EducationClimb({ education, climb }: EducationClimbProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const containerRef = useRef<HTMLDivElement>(null);
  const routePathRef = useRef<SVGPathElement>(null);
  const maskPathRef = useRef<SVGPathElement>(null);
  const markerRef = useRef<SVGGElement>(null);
  const nodeRefs = useRef<Record<string, SVGGElement | null>>({});
  const nodeLengthsRef = useRef<Partial<Record<CheckpointId, number>>>({});
  const currentMarkerLengthRef = useRef<number | null>(null);
  const markerAnimRafRef = useRef(0);
  const routeAnimRafRef = useRef(0);
  const routeDrawnRef = useRef(false);

  const routeMaskId = useId();
  const summitGlowId = useId();
  const isInView = useInView(containerRef, { once: true, amount: 0.25 });
  const [useRouteMask, setUseRouteMask] = useState(false);

  const checkpoints = useMemo(
    () => buildCheckpoints(education, climb),
    [education, climb],
  );

  const defaultSelectedId: CheckpointId = useMemo(() => {
    if (checkpoints.some((cp) => cp.id === "mid")) {
      return "mid";
    }
    return checkpoints[0]?.id ?? "foundations";
  }, [checkpoints]);

  const [selectedId, setSelectedId] = useState<CheckpointId>(defaultSelectedId);

  const activeCheckpoint =
    checkpoints.find((cp) => cp.id === selectedId) ?? checkpoints[0];

  const routeIds = useMemo(
    () => checkpoints.map((cp) => cp.id),
    [checkpoints],
  );

  const geometry = useMemo(
    () => buildMountainGeometry(routeIds),
    [routeIds],
  );

  const initialMarkerPoint =
    geometry.points[defaultSelectedId] ?? geometry.points.foundations;
  const summitPoint = geometry.points.curiosity;
  const hasSummit = checkpoints.some((cp) => cp.id === "curiosity");
  const isCuriositySelected = activeCheckpoint?.id === "curiosity";

  // Measure path lengths for checkpoints and prepare the scroll-in route mask.
  useEffect(() => {
    const path = routePathRef.current;
    if (!path || checkpoints.length === 0) {
      return undefined;
    }

    const lengths: Partial<Record<CheckpointId, number>> = {};
    for (const cp of checkpoints) {
      lengths[cp.id] = findNearestPathLength(path, geometry.points[cp.id]);
    }
    nodeLengthsRef.current = lengths;

    const initialLen = lengths[selectedId] ?? 0;
    currentMarkerLengthRef.current = initialLen;
    if (markerRef.current) {
      const pt = path.getPointAtLength(initialLen);
      markerRef.current.setAttribute(
        "transform",
        `translate(${pt.x.toFixed(2)} ${pt.y.toFixed(2)})`,
      );
    }

    if (prefersReducedMotion || routeDrawnRef.current) {
      setUseRouteMask(false);
      return undefined;
    }

    const totalLen = path.getTotalLength();
    if (totalLen > 0 && maskPathRef.current) {
      maskPathRef.current.style.strokeDasharray = `${totalLen}`;
      maskPathRef.current.style.strokeDashoffset = `${totalLen}`;
      setUseRouteMask(true);
    }

    return undefined;
    // Run on geometry/checkpoint changes only; selectedId movement is handled separately.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geometry, checkpoints, prefersReducedMotion]);

  // Draw the dashed route from bottom to top once when scrolled into view.
  useEffect(() => {
    if (prefersReducedMotion || routeDrawnRef.current || !isInView) {
      return undefined;
    }

    const path = routePathRef.current;
    const maskPath = maskPathRef.current;
    if (!path || !maskPath) {
      return undefined;
    }

    const totalLen = path.getTotalLength();
    if (totalLen <= 0) {
      routeDrawnRef.current = true;
      setUseRouteMask(false);
      return undefined;
    }

    routeDrawnRef.current = true;
    const duration = 950;
    const startTime = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      maskPath.style.strokeDashoffset = `${(totalLen * (1 - eased)).toFixed(2)}`;
      if (t < 1) {
        routeAnimRafRef.current = window.requestAnimationFrame(tick);
      } else {
        setUseRouteMask(false);
      }
    };

    routeAnimRafRef.current = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(routeAnimRafRef.current);
  }, [isInView, prefersReducedMotion]);

  // Animate the red marker along the route path when the selected checkpoint changes.
  useEffect(() => {
    const path = routePathRef.current;
    const marker = markerRef.current;
    const targetLen = nodeLengthsRef.current[selectedId];
    if (!path || !marker || targetLen === undefined) {
      return undefined;
    }

    window.cancelAnimationFrame(markerAnimRafRef.current);

    const startLen = currentMarkerLengthRef.current ?? targetLen;
    if (prefersReducedMotion || Math.abs(targetLen - startLen) < 0.5) {
      currentMarkerLengthRef.current = targetLen;
      const pt = path.getPointAtLength(targetLen);
      marker.setAttribute(
        "transform",
        `translate(${pt.x.toFixed(2)} ${pt.y.toFixed(2)})`,
      );
      return undefined;
    }

    const duration = 900;
    const startTime = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const len = startLen + (targetLen - startLen) * eased;
      currentMarkerLengthRef.current = len;
      const pt = path.getPointAtLength(len);
      marker.setAttribute(
        "transform",
        `translate(${pt.x.toFixed(2)} ${pt.y.toFixed(2)})`,
      );
      if (t < 1) {
        markerAnimRafRef.current = window.requestAnimationFrame(tick);
      }
    };

    markerAnimRafRef.current = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(markerAnimRafRef.current);
  }, [selectedId, prefersReducedMotion]);

  const selectByIndex = useCallback(
    (index: number, moveFocus: boolean) => {
      const next = checkpoints[index];
      if (!next) return;
      setSelectedId(next.id);
      if (moveFocus) {
        window.requestAnimationFrame(() => {
          nodeRefs.current[next.id]?.focus();
        });
      }
    },
    [checkpoints],
  );

  const handleNodeKeyDown = useCallback(
    (event: KeyboardEvent<SVGGElement>, index: number) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        selectByIndex(index, false);
        return;
      }

      if (event.key === "ArrowUp" || event.key === "ArrowRight") {
        event.preventDefault();
        selectByIndex(Math.min(checkpoints.length - 1, index + 1), true);
        return;
      }

      if (event.key === "ArrowDown" || event.key === "ArrowLeft") {
        event.preventDefault();
        selectByIndex(Math.max(0, index - 1), true);
        return;
      }

      if (event.key === "Home") {
        event.preventDefault();
        selectByIndex(0, true);
        return;
      }

      if (event.key === "End") {
        event.preventDefault();
        selectByIndex(checkpoints.length - 1, true);
      }
    },
    [checkpoints.length, selectByIndex],
  );

  // Fallback: if climb is empty, render only the formal education card.
  if (climb.length === 0) {
    const entry = education[0];
    if (!entry) return null;
    const headingLine = entry.field
      ? `${entry.degree}, ${entry.field}`
      : entry.degree;
    const graduationYear = entry.expectedGraduation ?? entry.expectedYear;

    return (
      <Reveal>
        <div className="rounded-[10px] border border-border border-t-2 border-t-accent bg-surface p-6 sm:p-9 lg:px-10">
          <h3 className="font-heading text-2xl font-bold uppercase tracking-wide text-text">
            {headingLine}
          </h3>
          <p className="mt-1 text-base text-text/90">{entry.institution}</p>
          <div className="mt-4 space-y-1 font-mono text-xs uppercase tracking-wider">
            {graduationYear && (
              <p className="text-muted">
                Expected graduation: {graduationYear}
              </p>
            )}
            {entry.cgpa && (
              <p className="text-gold">Current CGPA: {entry.cgpa}</p>
            )}
          </div>
        </div>
      </Reveal>
    );
  }

  return (
    <Reveal>
      <div ref={containerRef} className="space-y-4">
        <div className="grid grid-cols-1 gap-7 min-[820px]:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)] min-[820px]:items-center">
          <div className="relative">
            <svg
              viewBox={geometry.viewBox}
              role="img"
              aria-label="Contour mountain route of education checkpoints"
              className="h-auto w-full select-none"
            >
              <defs>
                <mask id={routeMaskId} maskUnits="userSpaceOnUse">
                  <path
                    ref={maskPathRef}
                    d={geometry.routePath}
                    fill="none"
                    stroke="white"
                    strokeWidth={10}
                    strokeLinecap="round"
                  />
                </mask>
                <radialGradient id={summitGlowId}>
                  <stop offset="0" stopColor="#D9A441" stopOpacity={0.55} />
                  <stop offset="1" stopColor="#D9A441" stopOpacity={0} />
                </radialGradient>
              </defs>

              {geometry.rows.map((row, idx) => (
                <g key={`contour-row-${idx}`}>
                  <path d={row.fillPath} fill="#0B0B0C" />
                  <path
                    d={row.linePath}
                    fill="none"
                    stroke="#ECE8E1"
                    strokeOpacity={row.strokeOpacity}
                    strokeWidth={row.strokeWidth}
                  />
                </g>
              ))}

              {geometry.bands.map((band) => (
                <g key={band.id} aria-hidden="true">
                  <line
                    x1={MOUNTAIN_X0}
                    x2={MOUNTAIN_X1}
                    y1={band.y}
                    y2={band.y}
                    stroke="rgba(236, 232, 225, 0.12)"
                    strokeDasharray="2 4"
                    strokeWidth={1}
                  />
                  <text
                    x={32}
                    y={band.y - 6}
                    fill="#8a867f"
                    fontFamily="var(--font-mono)"
                    className="text-[10px] uppercase"
                    style={{
                      letterSpacing: "0.2em",
                      paintOrder: "stroke",
                      stroke: "#0B0B0C",
                      strokeWidth: 4,
                    }}
                  >
                    {band.label}
                  </text>
                </g>
              ))}

              {geometry.routePath && (
                <path
                  ref={routePathRef}
                  d={geometry.routePath}
                  fill="none"
                  stroke="#D9A441"
                  strokeWidth={1.6}
                  strokeDasharray="5 6"
                  strokeLinecap="round"
                  mask={useRouteMask ? `url(#${routeMaskId})` : undefined}
                />
              )}

              {hasSummit && (
                <circle
                  cx={summitPoint.x}
                  cy={summitPoint.y}
                  r={70}
                  fill={`url(#${summitGlowId})`}
                  aria-hidden="true"
                  className="pointer-events-none"
                  style={{
                    opacity: isCuriositySelected ? 1 : 0.35,
                    transition: prefersReducedMotion
                      ? "none"
                      : "opacity 400ms ease",
                  }}
                />
              )}

              <g
                ref={markerRef}
                transform={`translate(${initialMarkerPoint.x} ${initialMarkerPoint.y})`}
                className="pointer-events-none"
                aria-hidden="true"
              >
                <circle cx={0} cy={0} r={13} fill="#E8352B" opacity={0.25} />
                <circle cx={0} cy={0} r={5} fill="#E8352B" />
              </g>

              {checkpoints.map((cp, index) => {
                const pt = geometry.points[cp.id];
                const isSelected = activeCheckpoint?.id === cp.id;
                const isSummit = cp.level === "summit";
                const labelPos = getLabelPlacement(cp.id, pt);

                return (
                  <g
                    key={cp.id}
                    ref={(el) => {
                      nodeRefs.current[cp.id] = el;
                    }}
                    role="button"
                    tabIndex={isSelected ? 0 : -1}
                    aria-label={cp.title}
                    aria-pressed={isSelected}
                    onClick={() => selectByIndex(index, false)}
                    onKeyDown={(event) => handleNodeKeyDown(event, index)}
                    className="group cursor-pointer outline-none focus-visible:[&_.node-focus-ring]:opacity-100"
                  >
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={16}
                      fill="transparent"
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSummit ? 12 : 10.5}
                      fill="none"
                      stroke="#D9A441"
                      strokeWidth={2.5}
                      className="node-focus-ring opacity-0 transition-opacity"
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSummit ? 8 : 6.5}
                      fill={isSelected ? "#D9A441" : "#0B0B0C"}
                      stroke={isSelected ? "#D9A441" : "#8a867f"}
                      strokeWidth={1.6}
                      className={
                        isSelected
                          ? undefined
                          : "transition-colors group-hover:stroke-[#ECE8E1]"
                      }
                    />
                    <text
                      x={labelPos.x}
                      y={labelPos.y}
                      textAnchor={labelPos.textAnchor}
                      fontFamily="var(--font-mono)"
                      fill={isSelected ? "#D9A441" : "#8a867f"}
                      className={`text-[15px] min-[820px]:text-[12px] uppercase ${
                        isSelected
                          ? ""
                          : "transition-colors group-hover:fill-[#ECE8E1]"
                      }`}
                      style={{
                        letterSpacing: "0.08em",
                        paintOrder: "stroke",
                        stroke: "#0B0B0C",
                        strokeWidth: 5,
                        strokeLinejoin: "round",
                      }}
                    >
                      {cp.label}
                    </text>
                  </g>
                );
              })}

              {hasSummit && (
                <g aria-hidden="true" className="pointer-events-none">
                  <line
                    x1={summitPoint.x}
                    y1={summitPoint.y - 9}
                    x2={summitPoint.x}
                    y2={summitPoint.y - 34}
                    stroke="#D9A441"
                    strokeWidth={1.6}
                  />
                  <path
                    d={`M${summitPoint.x},${summitPoint.y - 34} L${summitPoint.x + 20},${summitPoint.y - 28} L${summitPoint.x},${summitPoint.y - 22} Z`}
                    fill="#E8352B"
                  />
                </g>
              )}
            </svg>
          </div>

          <div
            role="region"
            aria-label="Checkpoint details"
            aria-live="polite"
            className="self-center rounded-[10px] border border-border border-t-2 border-t-accent bg-surface p-6 sm:p-9 lg:px-10"
          >
            {activeCheckpoint && (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeCheckpoint.id}
                  initial={
                    prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }
                  }
                  animate={
                    prefersReducedMotion ? { opacity: 1 } : { opacity: 1, y: 0 }
                  }
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : { opacity: 0, y: -8 }
                  }
                  transition={{
                    duration: prefersReducedMotion ? 0.15 : 0.25,
                    ease: [0.22, 1, 0.36, 1],
                  }}
                  className="space-y-4"
                >
                  <span className="block font-mono text-xs uppercase tracking-[0.14em] text-gold">
                    {activeCheckpoint.eyebrow}
                  </span>

                  <div className="space-y-1.5">
                    <h3 className="font-heading text-[30px] font-bold uppercase leading-[1.05] tracking-wide text-text sm:text-[34px]">
                      {activeCheckpoint.title}
                    </h3>
                    {activeCheckpoint.subtitle && (
                      <p className="text-base text-text/90">
                        {activeCheckpoint.subtitle}
                      </p>
                    )}
                  </div>

                  {activeCheckpoint.body && (
                    <p className="text-sm leading-[1.6] text-muted sm:text-base">
                      {activeCheckpoint.body}
                    </p>
                  )}

                  {activeCheckpoint.tags && activeCheckpoint.tags.length > 0 && (
                    <ul className="flex flex-wrap gap-2 pt-1">
                      {activeCheckpoint.tags.map((tag) => (
                        <li
                          key={`${activeCheckpoint.id}-${tag}`}
                          className="rounded-sm border border-border bg-bg px-2.5 py-1 font-mono text-[11px] text-text"
                        >
                          {tag}
                        </li>
                      ))}
                    </ul>
                  )}

                  {activeCheckpoint.meta && activeCheckpoint.meta.length > 0 && (
                    <div className="space-y-1.5 border-t border-border pt-4 font-mono text-xs uppercase tracking-wider">
                      {activeCheckpoint.meta.map((line) => (
                        <p
                          key={line.text}
                          className={line.gold ? "text-gold" : "text-muted"}
                        >
                          {line.text}
                        </p>
                      ))}
                    </div>
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2 min-[820px]:hidden">
          {checkpoints.map((cp, index) => {
            const isSelected = activeCheckpoint?.id === cp.id;
            return (
              <button
                key={`mobile-cp-${cp.id}`}
                type="button"
                aria-pressed={isSelected}
                onClick={() => selectByIndex(index, false)}
                className={`cursor-pointer rounded-sm border px-3 py-1.5 font-mono text-xs uppercase tracking-wider transition-colors ${
                  isSelected
                    ? "border-gold bg-surface text-gold"
                    : "border-border bg-bg text-muted hover:text-text"
                }`}
              >
                {cp.label}
              </button>
            );
          })}
        </div>
      </div>
    </Reveal>
  );
}
