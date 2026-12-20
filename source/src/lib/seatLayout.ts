/**
 * Seat layout algorithms for all four chamber configurations.
 *
 * Every layout works in a fixed "natural" unit system (seat pitch = PITCH) and
 * returns the seats together with a tight, padded viewBox. The SVG is then
 * scaled to fit its container, so nothing can ever be clipped or over-zoomed.
 *
 * Seats are returned in *seating order*: for the curved layouts that means
 * sorted by angle, so each party fills a clean wedge instead of a ragged band.
 * seats[i] always corresponds to the i-th entry of the chamber's seat list.
 */

export interface SeatPos {
  index: number;
  x: number;
  y: number;
  r: number;
  /** Math angle (radians, y-up) of the seat around the chamber centre. */
  ang: number;
  /** Row / ring number, 0 = innermost. */
  row: number;
}

export interface ViewBox { x: number; y: number; w: number; h: number }

export interface LayoutResult {
  seats: SeatPos[];
  viewBox: ViewBox;
  cx: number;
  cy: number;
  /** Radius of innermost / outermost row (seat centres). 0 for grids. */
  innerR: number;
  outerR: number;
  /** True when seats sit on arcs around (cx, cy), so a radial majority line makes sense. */
  radial: boolean;
  pitch: number;
}

export const PITCH = 24;          // distance between neighbouring seats
export const SEAT_R = PITCH * 0.4; // seat radius
const PAD = PITCH * 1.5;           // breathing room around the outermost seats

// ── Helpers ───────────────────────────────────────────────────

/** Largest-remainder apportionment of `total` across `weights`. */
function apportion(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map(w => (w / sum) * total);
  const counts = exact.map(Math.floor);
  let left = total - counts.reduce((a, b) => a + b, 0);
  const order = exact
    .map((e, i) => ({ i, frac: e - Math.floor(e) }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left--) counts[order[k].i]++;
  return counts;
}

interface RawSeat { x: number; y: number; ang: number; row: number; t: number }

function finish(
  raw: RawSeat[],
  extra: Pick<LayoutResult, 'cx' | 'cy' | 'innerR' | 'outerR' | 'radial'>,
  extraPts: { x: number; y: number }[] = [],
): LayoutResult {
  // Seating order: by position along the arc, then inner row first.
  raw.sort((a, b) => a.t - b.t || a.row - b.row);
  const seats: SeatPos[] = raw.map((s, i) => ({
    index: i, x: s.x, y: s.y, r: SEAT_R, ang: s.ang, row: s.row,
  }));

  const pts = [...seats, ...extraPts];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  if (!isFinite(minX)) { minX = minY = 0; maxX = maxY = 100; }

  return {
    seats,
    viewBox: { x: minX - PAD, y: minY - PAD, w: maxX - minX + PAD * 2, h: maxY - minY + PAD * 2 },
    pitch: PITCH,
    ...extra,
  };
}

/**
 * Concentric arcs spanning `sweep` radians, starting at math-angle `a0`
 * and running clockwise (decreasing angle).
 */
function arcLayout(
  total: number,
  { a0, sweep, rMin, closed }: { a0: number; sweep: number; rMin: number; closed: boolean },
): LayoutResult {
  const cx = 0, cy = 0;
  if (total <= 0) return finish([], { cx, cy, innerR: rMin, outerR: rMin, radial: true });

  // Capacity of a row: seats on an open arc include both end points.
  const cap = (r: number) => Math.max(1, Math.floor((sweep * r) / PITCH) + (closed ? 0 : 1));

  let rows = 1;
  const radii = (n: number) => Array.from({ length: n }, (_, i) => rMin + i * PITCH);
  while (radii(rows).reduce((s, r) => s + cap(r), 0) < total && rows < 60) rows++;

  const rr = radii(rows);
  const counts = apportion(total, rr);

  const raw: RawSeat[] = [];
  rr.forEach((r, row) => {
    const n = counts[row];
    for (let j = 0; j < n; j++) {
      const t = n === 1 ? 0.5 : closed ? j / n : j / (n - 1);
      const ang = a0 - t * sweep;
      raw.push({ x: cx + r * Math.cos(ang), y: cy - r * Math.sin(ang), ang, row, t });
    }
  });

  return finish(raw, { cx, cy, innerR: rr[0], outerR: rr[rows - 1], radial: true },
    // make sure the hole/baseline is part of the box so the centre label has room
    closed ? [] : [{ x: cx, y: cy }]);
}

// ── HEMICYCLE ────────────────────────────────────────────────

export function hemicycleLayout(total: number): LayoutResult {
  const res = arcLayout(total, { a0: Math.PI, sweep: Math.PI, rMin: PITCH * 3.2, closed: false });
  return res;
}

// ── HORSESHOE ────────────────────────────────────────────────
// A wide arc (220°) that wraps round the speaker, open at the bottom.

export function horseshoeLayout(total: number): LayoutResult {
  const a0 = (200 * Math.PI) / 180;
  const sweep = (220 * Math.PI) / 180;
  return arcLayout(total, { a0, sweep, rMin: PITCH * 3, closed: false });
}

// ── CIRCULAR ─────────────────────────────────────────────────
// Full concentric rings, starting at 12 o'clock and running clockwise.

export function circularLayout(total: number): LayoutResult {
  return arcLayout(total, { a0: Math.PI / 2, sweep: Math.PI * 2, rMin: PITCH * 2.2, closed: true });
}

// ── RECTANGULAR ──────────────────────────────────────────────
// Benches in a grid. Filled column by column so each party forms a vertical block.

export function rectangularLayout(total: number): LayoutResult {
  if (total <= 0) return finish([], { cx: 0, cy: 0, innerR: 0, outerR: 0, radial: false });

  const cols = Math.max(1, Math.round(Math.sqrt(total * 1.8)));
  const rows = Math.ceil(total / cols);

  const raw: RawSeat[] = [];
  for (let i = 0; i < total; i++) {
    const col = Math.floor(i / rows);
    const row = i % rows;
    raw.push({ x: col * PITCH, y: row * PITCH, ang: 0, row, t: col });
  }
  // keep column-major order stable
  raw.forEach((s, i) => { s.t = s.t * 1000 + (i % rows) / 1000; s.row = 0; });
  return finish(raw, { cx: 0, cy: 0, innerR: 0, outerR: 0, radial: false });
}

// ── Dispatcher ───────────────────────────────────────────────

export type LayoutName = 'hemicycle' | 'rectangular' | 'horseshoe' | 'circular';

export function computeLayout(layout: LayoutName, total: number): LayoutResult {
  switch (layout) {
    case 'rectangular': return rectangularLayout(total);
    case 'horseshoe':   return horseshoeLayout(total);
    case 'circular':    return circularLayout(total);
    default:            return hemicycleLayout(total);
  }
}
