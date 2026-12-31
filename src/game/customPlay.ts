import { clampToField, dist, pathLength, simplify } from './geometry';
import { BALL_X, BASE_FORMATION, flip, isBack, RECEIVER_IDS } from './formations';
import type { Formation, Play, PlayKind, SkillId, Vec } from './types';

/** What the player has drawn so far. Paths include the starting spot. */
export interface Drawing {
  formation: Formation;
  paths: Partial<Record<SkillId, Vec[]>>;
  handoffTo: SkillId | null;
}

export const EMPTY_DRAWING: Drawing = { formation: BASE_FORMATION, paths: {}, handoffTo: null };
const HANDOFF_RADIUS = 2.4;
const MIN_ROUTE = 1.2;

/** Changes where players line up. Routes already drawn move with the players who run them. */
export function setFormation(d: Drawing, formation: Formation): Drawing {
  const paths: Drawing['paths'] = {};
  for (const [id, path] of Object.entries(d.paths) as [SkillId, Vec[]][]) {
    const from = d.formation.spots[id];
    const to = formation.spots[id];
    paths[id] = path.map((v, i) => (i === 0 ? { ...to } : clampToField({ x: v.x + to.x - from.x, y: v.y + to.y - from.y }, 100)));
  }
  return { ...d, formation, paths };
}

/** Turns the whole play around, routes included. */
export function mirror(d: Drawing): Drawing {
  const paths = Object.fromEntries(Object.entries(d.paths).map(([id, path]) => [id, path.map((v) => ({ x: 2 * BALL_X - v.x, y: v.y }))]));
  return { ...d, formation: flip(d.formation), paths };
}

export const clearRoutes = (d: Drawing): Drawing => ({ ...EMPTY_DRAWING, formation: d.formation });

/** Finish a drag. A QB line that ends on a teammate becomes a handoff. */
export function addStroke(drawing: Drawing, id: SkillId, raw: Vec[], yardsToGoal: number): Drawing {
  if (raw.length < 2) return drawing;
  const points = simplify(raw.map((v) => clampToField(v, yardsToGoal)), 0.6);
  points[0] = { ...drawing.formation.spots[id] };
  if (id === 'QB') {
    const mate = teammateAt(drawing.formation, points[points.length - 1]);
    if (mate) {
      const { QB: _dropped, ...paths } = drawing.paths;
      return { ...drawing, paths, handoffTo: mate };
    }
  }
  if (pathLength(points) < MIN_ROUTE) return drawing;
  return {
    ...drawing,
    paths: { ...drawing.paths, [id]: points },
    handoffTo: id === 'QB' ? null : drawing.handoffTo,
  };
}

function teammateAt(f: Formation, spot: Vec): SkillId | null {
  const [id] = [...RECEIVER_IDS].sort((a, b) => dist(f.spots[a], spot) - dist(f.spots[b], spot));
  return dist(f.spots[id], spot) < HANDOFF_RADIUS ? id : null;
}

export const hasDrawing = (d: Drawing) => d.handoffTo !== null || Object.keys(d.paths).length > 0;

/** A QB path that crosses the line is a keeper. Behind the line it is a rollout. */
const isKeeper = (path?: Vec[]) => !!path && path[path.length - 1].y > 0.5;

export function drawingProblem(d: Drawing): string | null {
  if (!hasDrawing(d)) return 'Draw at least one route or a handoff first.';
  const receivers = Object.keys(d.paths).filter((id) => id !== 'QB');
  if (!d.handoffTo && !isKeeper(d.paths.QB) && receivers.length === 0) {
    return 'The QB needs someone to throw to. Draw a route for a receiver.';
  }
  return null;
}

export function buildCustomPlay(d: Drawing): Play {
  const { formation } = d;
  const { spots } = formation;
  const routes: Play['routes'] = {};
  for (const [id, path] of Object.entries(d.paths) as [SkillId, Vec[]][]) routes[id] = path.slice(1);

  const carrier = d.handoffTo ?? (isKeeper(d.paths.QB) ? 'QB' : undefined);
  if (carrier && !routes[carrier]) {
    // A handoff with no path drawn goes straight ahead behind the guard.
    routes[carrier] = [{ x: 25.8, y: -2 }, { x: 25.8, y: 8 }];
  }
  if (carrier && carrier !== 'QB' && !isBack(formation, carrier)) {
    // A player who is not in the backfield has to come back to the QB to take the ball.
    const from = spots[carrier].x < BALL_X ? -1.4 : 1.4;
    routes[carrier] = [{ x: spots.QB.x + from, y: Math.min(spots.QB.y - 0.8, -3.4) }, ...routes[carrier]!];
  }
  return {
    id: 'custom', formation, name: 'Your drawn play', custom: true, carrier, routes,
    kind: carrier ? 'run' : classify(formation, routes),
    tagline: 'Drawn on the field.',
  };
}

function classify(f: Formation, routes: Play['routes']): PlayKind {
  const depths = (Object.entries(routes) as [SkillId, Vec[]][])
    .filter(([id]) => id !== 'QB')
    .map(([, path]) => Math.max(...path.map((v) => v.y)));
  const deepest = Math.max(...depths);
  const [only] = Object.keys(routes).filter((id) => id !== 'QB') as SkillId[];
  if (depths.length === 1 && isBack(f, only) && deepest < 1) return 'screen';
  return deepest >= 13 ? 'deep' : 'quick';
}
