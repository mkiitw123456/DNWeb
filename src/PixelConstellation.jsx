import { useMemo } from "react";

// The star maps are already normalized coordinates. Rasterizing them onto a
// small integer grid gives every constellation a consistent mosaic look with
// zero image requests. One <path> per icon keeps the DOM cost negligible.
const DEFAULT_GRID = 20;

function toCell([x, y], grid) {
  const clamp = (v) => Math.max(0, Math.min(grid - 1, Math.round(v * (grid - 1))));
  return [clamp(x), clamp(y)];
}

function lineCells([x0, y0], [x1, y1]) {
  const cells = [];
  const dx = Math.abs(x1 - x0);
  const sx = x0 < x1 ? 1 : -1;
  const dy = -Math.abs(y1 - y0);
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    cells.push([x0, y0]);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
  return cells;
}

function rasterize(starMap, grid) {
  const points = starMap.map((point) => toCell(point, grid));
  const line = new Set();
  for (let i = 1; i < points.length; i += 1) {
    for (const [x, y] of lineCells(points[i - 1], points[i])) line.add(`${x},${y}`);
  }
  const path = [...line]
    .map((key) => key.split(",").map(Number))
    .map(([x, y]) => `M${x} ${y}h1v1h-1Z`)
    .join("");
  return { path, points };
}

export default function PixelConstellation({ entry, grid = DEFAULT_GRID, className = "" }) {
  const { path, points } = useMemo(
    () => rasterize(entry.starMap, grid),
    [entry.starMap, grid],
  );
  const ink = entry.color || "#8bbba5";
  return (
    <svg
      className={`pixel-constellation${entry.lit ? " is-lit" : ""}${className ? ` ${className}` : ""}`}
      viewBox={`0 0 ${grid} ${grid}`}
      shapeRendering="crispEdges"
      style={{ "--star-ink": ink }}
      aria-hidden="true"
    >
      <path d={path} fill={entry.lit ? ink : "#49506b"} opacity={entry.lit ? 0.78 : 0.42} />
      {points.map(([x, y], i) => (
        <g key={i}>
          <rect x={x - 1} y={y - 1} width="3" height="3" fill={ink} opacity={entry.lit ? 0.28 : 0.08} />
          <rect x={x} y={y} width="1" height="1" fill={entry.lit ? "#fff8dd" : "#9aa1bf"} opacity={entry.lit ? 1 : 0.65} />
        </g>
      ))}
    </svg>
  );
}
