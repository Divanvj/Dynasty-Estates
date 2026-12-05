/**
 * Geometry for the console's hand-drawn SVG charts (Aurora Glass). Pure, tested
 * in CI (tests/console-part1.test.mjs).
 */

export type Point = [number, number];

/**
 * Places values left to right across `w`, highest at the top of `h`, inside
 * `pad`. A flat series (or a single value) sits at mid-height rather than
 * dividing by zero.
 */
export function scalePoints(values: number[], w: number, h: number, pad = 6): Point[] {
  if (!values.length) return [];
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min;
  const step = values.length > 1 ? (w - pad * 2) / (values.length - 1) : 0;
  return values.map((v, i) => [pad + i * step, span === 0 ? h / 2 : h - pad - ((v - min) / span) * (h - pad * 2)]);
}

/** A smooth line through the points: each segment's control points sit at its horizontal midpoint. */
export function smoothPath(points: Point[]): string {
  if (!points.length) return "";
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const mx = (x0 + x1) / 2;
    d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
  }
  return d;
}

/** Stroke dash values that fill a ring of radius `r` to `pct` percent (clamped 0–100). */
export function ringDash(pct: number, r: number): { circumference: number; offset: number } {
  const circumference = 2 * Math.PI * r;
  const clamped = Math.min(100, Math.max(0, pct));
  return { circumference, offset: circumference * (1 - clamped / 100) };
}
