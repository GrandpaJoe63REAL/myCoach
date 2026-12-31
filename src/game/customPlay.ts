import { FIELD_WIDTH } from './constants';
import { clampToField, dist, pathLength, simplify } from './geometry';
import { FORMATION } from './playbook';
import type { Play, PlayKind, SkillId, Vec } from './types';

/** What the player has drawn so far. Paths include the starting spot. */
export interface Drawing {
  paths: Partial<Record<SkillId, Vec[]>>;
  handoffTo: SkillId | null;
}

export const EMPTY_DRAWING: Drawing = { paths: {}, handoffTo: null };
const HANDOFF_RADIUS = 2.4;
const MIN_ROUTE = 1.2;

/** Finish a drag. A QB line that ends on a teammate becomes a handoff. */
export function addStroke(drawing: Drawing, id: SkillId, raw: Vec[], yardsToGoal: number): Drawing {
  if (raw.length < 2) return drawing;
  const points = simplify(raw.map((v) => clampToField(v, yardsToGoal)), 0.6);
  points[0] = { ...FORMATION[id] };
  if (id === 'QB') {
    const mate = teammateAt(points[points.length - 1]);
    if (mate) {
      const { QB: _dropped, ...paths } = drawing.paths;
      return { paths, handoffTo: mate };
    }
  }
  if (pathLength(points) < MIN_ROUTE) return drawing;
  return {
    paths: { ...drawing.paths, [id]: points },
    handoffTo: id === 'QB' ? null : drawing.handoffTo,
  };
}

function teammateAt(spot: Vec): SkillId | null {
  const ids: SkillId[] = ['RB', 'X', 'H', 'Z', 'TE'];
  return ids.find((id) => dist(FORMATION[id], spot) < HANDOFF_RADIUS) ?? null;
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
  const routes: Play['routes'] = {};
  for (const [id, path] of Object.entries(d.paths) as [SkillId, Vec[]][]) routes[id] = path.slice(1);

  const carrier = d.handoffTo ?? (isKeeper(d.paths.QB) ? 'QB' : undefined);
  if (carrier && !routes[carrier]) {
    // A handoff with no path drawn goes straight ahead behind the guard.
    routes[carrier] = [{ x: 25.8, y: -2 }, { x: 25.8, y: 8 }];
  }
  if (carrier && carrier !== 'QB' && carrier !== 'RB') {
    // A receiver has to come back to the QB to take the ball.
    const from = FORMATION[carrier].x < FIELD_WIDTH / 2 ? -1.4 : 1.4;
    routes[carrier] = [{ x: FORMATION.QB.x + from, y: FORMATION.QB.y - 0.8 }, ...routes[carrier]!];
  }
  return {
    id: 'custom', name: 'Your drawn play', custom: true, carrier, routes,
    kind: carrier ? 'run' : classify(routes),
    tagline: 'Drawn on the field.',
  };
}

function classify(routes: Play['routes']): PlayKind {
  const depths = (Object.entries(routes) as [SkillId, Vec[]][])
    .filter(([id]) => id !== 'QB')
    .map(([, path]) => Math.max(...path.map((v) => v.y)));
  const deepest = Math.max(...depths);
  if (routes.RB && Math.max(...routes.RB.map((v) => v.y)) < 1 && depths.length === 1) return 'screen';
  return deepest >= 13 ? 'deep' : 'quick';
}
