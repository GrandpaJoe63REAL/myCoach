import { END_ZONE, FIELD_WIDTH } from './constants';
import type { Vec } from './types';

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const mix = (a: Vec, b: Vec, t: number): Vec => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });
export const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);

/** Move from `a` toward `b` by at most `step` yards. */
export function moveToward(a: Vec, b: Vec, step: number): Vec {
  const d = dist(a, b);
  return d <= step || d === 0 ? { ...b } : mix(a, b, step / d);
}

/** Keep a point inside the sidelines and the back of the end zone. */
export function clampToField(p: Vec, yardsToGoal: number): Vec {
  return { x: clamp(p.x, 0.8, FIELD_WIDTH - 0.8), y: clamp(p.y, -14, yardsToGoal + END_ZONE - 0.8) };
}

export function pathLength(path: Vec[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += dist(path[i - 1], path[i]);
  return total;
}

/** The point `d` yards along a polyline. Stops at the end. */
export function pointAlong(path: Vec[], d: number): Vec {
  let left = d;
  for (let i = 1; i < path.length; i++) {
    const seg = dist(path[i - 1], path[i]);
    if (left <= seg && seg > 0) return mix(path[i - 1], path[i], left / seg);
    left -= seg;
  }
  return { ...path[path.length - 1] };
}

/** Turn angle in degrees at point `i` of a path. */
export function turnAngle(path: Vec[], i: number): number {
  if (i <= 0 || i >= path.length - 1) return 0;
  const a = Math.atan2(path[i].y - path[i - 1].y, path[i].x - path[i - 1].x);
  const b = Math.atan2(path[i + 1].y - path[i].y, path[i + 1].x - path[i].x);
  const deg = Math.abs(((b - a) * 180) / Math.PI);
  return deg > 180 ? 360 - deg : deg;
}

/** Ramer-Douglas-Peucker: turns a hand-drawn squiggle into a few clean waypoints. */
export function simplify(points: Vec[], tolerance: number): Vec[] {
  if (points.length < 3) return points;
  const a = points[0];
  const b = points[points.length - 1];
  const len = dist(a, b);
  let worst = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const d = len === 0
      ? dist(p, a)
      : Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / len;
    if (d > worst) {
      worst = d;
      index = i;
    }
  }
  if (worst <= tolerance) return [a, b];
  return [...simplify(points.slice(0, index + 1), tolerance).slice(0, -1), ...simplify(points.slice(index), tolerance)];
}
