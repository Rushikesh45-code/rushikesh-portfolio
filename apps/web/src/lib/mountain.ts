export type CheckpointId = "foundations" | "backend" | "mid" | "curiosity";

export interface MountainPoint {
  x: number;
  y: number;
}

export interface MountainRow {
  fillPath: string;
  linePath: string;
  strokeOpacity: number;
  strokeWidth: number;
}

export interface HeightBand {
  id: "base" | "mid" | "summit";
  label: string;
  y: number;
}

export interface MountainGeometry {
  viewBox: string;
  rows: MountainRow[];
  points: Record<CheckpointId, MountainPoint>;
  routePath: string;
  bands: HeightBand[];
}

export const MOUNTAIN_VIEWBOX = "0 -34 520 674";
export const MOUNTAIN_X0 = 24;
export const MOUNTAIN_X1 = 496;

const N_ROWS = 38;
const Y0 = 190;
const Y1 = 600;
const SAMPLES = 120;

const CHECKPOINT_COORDS: Record<CheckpointId, { x: number; d: number }> = {
  foundations: { x: 0.27, d: 0.93 },
  backend: { x: 0.66, d: 0.76 },
  mid: { x: 0.38, d: 0.6 },
  curiosity: { x: 0.52, d: 0.445 },
};

function gaussian(
  x: number,
  d: number,
  cx: number,
  cd: number,
  sx: number,
  sd: number,
  a: number,
): number {
  return a * Math.exp(-(((x - cx) ** 2) / sx + ((d - cd) ** 2) / sd));
}

function heightZ(x: number, d: number): number {
  let v =
    gaussian(x, d, 0.52, 0.45, 0.04, 0.07, 285) +
    gaussian(x, d, 0.22, 0.6, 0.03, 0.08, 120) +
    gaussian(x, d, 0.82, 0.57, 0.035, 0.08, 135) +
    gaussian(x, d, 0.36, 0.36, 0.05, 0.05, 85);
  v += 7 * Math.sin(x * 23 + d * 9) + 5 * Math.sin(x * 41 - d * 13);
  const edge = Math.min(1, Math.min(x, 1 - x) * 7);
  return Math.max(0, v * edge);
}

function roundCoord(value: number): number {
  return Math.round(value * 100) / 100;
}

export function projectMountainPoint(x: number, d: number): MountainPoint {
  return {
    x: roundCoord(MOUNTAIN_X0 + x * (MOUNTAIN_X1 - MOUNTAIN_X0)),
    y: roundCoord(Y0 + d * (Y1 - Y0) - heightZ(x, d)),
  };
}

function catmullRomToCubicPath(pts: MountainPoint[]): string {
  if (pts.length === 0) {
    return "";
  }
  const first = pts[0];
  if (!first) {
    return "";
  }
  if (pts.length === 1) {
    return `M ${first.x},${first.y}`;
  }

  const segments: string[] = [`M ${first.x},${first.y}`];
  for (let i = 0; i < pts.length - 1; i++) {
    const p1 = pts[i];
    const p2 = pts[i + 1];
    if (!p1 || !p2) continue;
    const p0 = pts[i - 1] ?? p1;
    const p3 = pts[i + 2] ?? p2;

    const c1x = roundCoord(p1.x + (p2.x - p0.x) / 6);
    const c1y = roundCoord(p1.y + (p2.y - p0.y) / 6);
    const c2x = roundCoord(p2.x - (p3.x - p1.x) / 6);
    const c2y = roundCoord(p2.y - (p3.y - p1.y) / 6);

    segments.push(`C ${c1x},${c1y} ${c2x},${c2y} ${p2.x},${p2.y}`);
  }

  return segments.join(" ");
}

export function buildMountainGeometry(
  routeIds: readonly CheckpointId[],
): MountainGeometry {
  const rows: MountainRow[] = [];

  for (let i = 0; i < N_ROWS; i++) {
    const d = i / (N_ROWS - 1);
    const coords: string[] = [];
    for (let j = 0; j <= SAMPLES; j++) {
      const p = projectMountainPoint(j / SAMPLES, d);
      coords.push(`${j === 0 ? "M" : "L"} ${p.x},${p.y}`);
    }
    const linePath = coords.join(" ");
    const fillPath = `${linePath} L ${MOUNTAIN_X1},${Y1 + 40} L ${MOUNTAIN_X0},${Y1 + 40} Z`;
    const isIndexLine = i % 6 === 5;
    const strokeOpacity = Number(
      ((isIndexLine ? 0.82 : 0.26) * (0.55 + 0.45 * d)).toFixed(4),
    );
    rows.push({
      fillPath,
      linePath,
      strokeOpacity,
      strokeWidth: isIndexLine ? 1.5 : 0.9,
    });
  }

  const getNodePoint = (id: CheckpointId): MountainPoint => {
    const coord = CHECKPOINT_COORDS[id];
    const projected = projectMountainPoint(coord.x, coord.d);
    return { x: projected.x, y: roundCoord(projected.y - 4) };
  };

  const points: Record<CheckpointId, MountainPoint> = {
    foundations: getNodePoint("foundations"),
    backend: getNodePoint("backend"),
    mid: getNodePoint("mid"),
    curiosity: getNodePoint("curiosity"),
  };

  const routePoints = routeIds.map((id) => points[id]);
  const routePath = catmullRomToCubicPath(routePoints);

  const bands: HeightBand[] = [
    { id: "summit", label: "SUMMIT", y: points.curiosity.y },
    { id: "mid", label: "MID", y: points.mid.y },
    {
      id: "base",
      label: "BASE",
      y: roundCoord(points.foundations.y - 20),
    },
  ];

  return {
    viewBox: MOUNTAIN_VIEWBOX,
    rows,
    points,
    routePath,
    bands,
  };
}
