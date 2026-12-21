/**
 * The lines of the Flow graph, as SVG path data, from where the nodes were laid out. The nodes are laid out by CSS (a
 * grid per lane, one column on a phone), so the lines follow them instead of fixing positions: same row, a straight
 * line between the titles; in one lane, from side to side (packages in columns); a later row, down to the gap between the lanes, across and down again; a send-back, a
 * dashed loop under the two nodes. Pure: the component measures, this draws.
 */

/** A laid-out box, in the graph's own coordinates. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** A line to draw, with where its label goes. */
export interface EdgePath {
  readonly d: string;
  readonly labelAt: { readonly x: number; readonly y: number } | null;
}

/** How far below the top of a node a same-row line runs: the height of the title. */
export const TITLE_OFFSET = 24;

/** How far under the lower of two nodes a send-back loops. */
export const BACK_DROP = 18;

/** The radius of the rounded corners. */
const CORNER = 8;

type Point = readonly [number, number];

/** An orthogonal path through `points`, with rounded corners. */
export function roundedPath(points: readonly Point[]): string {
  const [first, ...rest] = points;
  if (first === undefined) return '';
  let d = `M${first[0]},${first[1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const at = points[i];
    const next = points[i + 1];
    if (prev === undefined || at === undefined || next === undefined) continue;
    const r = Math.min(
      CORNER,
      Math.hypot(at[0] - prev[0], at[1] - prev[1]) / 2,
      Math.hypot(next[0] - at[0], next[1] - at[1]) / 2
    );
    const ax = at[0] - Math.sign(at[0] - prev[0]) * r;
    const ay = at[1] - Math.sign(at[1] - prev[1]) * r;
    const bx = at[0] + Math.sign(next[0] - at[0]) * r;
    const by = at[1] + Math.sign(next[1] - at[1]) * r;
    d += ` L${ax},${ay} Q${at[0]},${at[1]} ${bx},${by}`;
  }
  const last = rest.at(-1) ?? first;
  return `${d} L${last[0]},${last[1]}`;
}

const centreX = (box: Box): number => (box.left + box.right) / 2;
const sameRow = (a: Box, b: Box): boolean => Math.abs(a.top - b.top) < 12;

/**
 * The path from `a` to `b`. `gapY` is the middle of the gap between their lanes when they are in different lanes.
 * A send-back (`back`) is drawn only between two nodes of one row; on one column it is left to the node's words.
 * Null when there is nothing sensible to draw.
 */
export function edgePath(
  a: Box,
  b: Box,
  back: boolean,
  gapY: number | null
): EdgePath | null {
  if (back) {
    if (!sameRow(a, b)) return null;
    const y = Math.max(a.bottom, b.bottom) + BACK_DROP;
    const sx = centreX(a) - 18;
    const ex = centreX(b) + 18;
    return {
      d: roundedPath([
        [sx, a.bottom],
        [sx, y],
        [ex, y],
        [ex, b.bottom + 2],
      ]),
      labelAt: { x: (sx + ex) / 2, y },
    };
  }
  if (sameRow(a, b) && b.left > a.right) {
    const y = Math.max(a.top, b.top) + TITLE_OFFSET;
    return {
      d: roundedPath([
        [a.right, y],
        [b.left - 2, y],
      ]),
      labelAt: null,
    };
  }
  // Inside one lane (packages in columns): from the side of one to the side of the other, at their titles.
  if (gapY === null && b.left > a.right) {
    const sy = a.top + TITLE_OFFSET;
    const ey = b.top + TITLE_OFFSET;
    const mx = (a.right + b.left) / 2;
    return {
      d: roundedPath([
        [a.right, sy],
        [mx, sy],
        [mx, ey],
        [b.left - 2, ey],
      ]),
      labelAt: null,
    };
  }
  if (b.top > a.bottom) {
    const sx = centreX(a);
    const ex = centreX(b);
    if (Math.abs(sx - ex) < 2) {
      return {
        d: roundedPath([
          [sx, a.bottom],
          [ex, b.top - 2],
        ]),
        labelAt: null,
      };
    }
    const my = gapY ?? (a.bottom + b.top) / 2;
    return {
      d: roundedPath([
        [sx, a.bottom],
        [sx, my],
        [ex, my],
        [ex, b.top - 2],
      ]),
      labelAt: null,
    };
  }
  return null;
}
