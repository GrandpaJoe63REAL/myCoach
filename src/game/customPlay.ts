import { clampToField, dist, pathLength, simplify } from './geometry';
import { BALL_X, BASE_FORMATION, flip, isBack, RECEIVER_IDS } from './formations';
import type { Alert } from './progression';
import { presetPath, type PresetPick } from './routeTree';
import type { Formation, Play, PlayKind, SkillId, Vec } from './types';

/** What the player has drawn so far. Paths include the starting spot. */
export interface Drawing {
  formation: Formation;
  paths: Partial<Record<SkillId, Vec[]>>;
  handoffTo: SkillId | null;
  /** Who is running a route from the menu. Their path is in `paths` too. */
  presets: Partial<Record<SkillId, PresetPick>>;
  /** The QB's reads in order. Missing until you change them, so they follow the routes. */
  reads?: SkillId[];
  alert?: Alert;
}

export const EMPTY_DRAWING: Drawing = { formation: BASE_FORMATION, paths: {}, handoffTo: null, presets: {} };
const HANDOFF_RADIUS = 2.4;
const MIN_ROUTE = 1.2;

const without = <T,>(all: Partial<Record<SkillId, T>>, id: SkillId): Partial<Record<SkillId, T>> => {
  const { [id]: _dropped, ...rest } = all;
  return rest as Partial<Record<SkillId, T>>;
};

/** Gives a player a route from the menu, or none, so they block. They no longer take a handoff. */
export function setPreset(d: Drawing, id: SkillId, pick: PresetPick | null): Drawing {
  const handoffTo = d.handoffTo === id ? null : d.handoffTo;
  const path = pick && presetPath(d.formation, id, pick);
  if (!pick || !path) return { ...d, handoffTo, paths: without(d.paths, id), presets: without(d.presets, id) };
  return { ...d, handoffTo, paths: { ...d.paths, [id]: path }, presets: { ...d.presets, [id]: pick } };
}

/** Changes where players line up. Drawn routes move with the players who run them, and presets start over from the new spot. */
export function setFormation(d: Drawing, formation: Formation): Drawing {
  const paths: Drawing['paths'] = {};
  for (const [id, path] of Object.entries(d.paths) as [SkillId, Vec[]][]) {
    const pick = d.presets[id];
    const preset = pick && presetPath(formation, id, pick);
    if (preset) {
      paths[id] = preset;
      continue;
    }
    const from = d.formation.spots[id];
    const to = formation.spots[id];
    paths[id] = path.map((v, i) => (i === 0 ? { ...to } : clampToField({ x: v.x + to.x - from.x, y: v.y + to.y - from.y }, 100)));
  }
  return { ...d, formation, paths };
}

/** Turns the whole play around, routes included. */
export function mirror(d: Drawing): Drawing {
  const paths = Object.fromEntries(Object.entries(d.paths).map(([id, path]) => [id, path.map((v) => ({ x: 2 * BALL_X - v.x, y: v.y }))]));
  const presets = Object.fromEntries(Object.entries(d.presets).map(([id, pick]) => [id, pick.side ? { ...pick, side: pick.side === 'left' ? 'right' : 'left' } : pick]));
  return { ...d, formation: flip(d.formation), paths, presets };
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
      // A preset is a pass route, so whoever takes the ball drops it. A drawn path becomes where they run.
      const paths = without(drawing.presets[mate] ? without(drawing.paths, mate) : drawing.paths, 'QB');
      return { ...drawing, paths, handoffTo: mate, presets: without(drawing.presets, mate) };
    }
  }
  if (pathLength(points) < MIN_ROUTE) return drawing;
  return {
    ...drawing,
    paths: { ...drawing.paths, [id]: points },
    presets: without(drawing.presets, id),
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
  if (!hasDrawing(d)) return 'Give someone a route or draw a handoff first.';
  const receivers = Object.keys(d.paths).filter((id) => id !== 'QB');
  if (!d.handoffTo && !isKeeper(d.paths.QB) && receivers.length === 0) {
    return 'The QB needs someone to throw to. Give a receiver a route.';
  }
  return null;
}

export function buildCustomPlay(d: Drawing, as: { id: string; name: string } = { id: 'custom', name: 'Your drawn play' }): Play {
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
    ...as, formation, custom: true, carrier, routes, reads: d.reads, alert: d.alert,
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
