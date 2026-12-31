import { END_ZONE, FRAME_DT } from './constants';
import { isLinebacker } from './alignment';
import { DEFENSE_IDS } from './defense';
import { clampToField, dist, lerp, mix, moveToward, pathLength, pointAlong } from './geometry';
import { isInside, isSkill, OFFENSE_IDS, positionOf, underCenter } from './formations';
import { bell, between, type Rng } from './rng';
import type { DefenseCall, DefenseId, OffenseId, Play, PlayerId, PlayFacts, PlayResult, SkillId, Vec } from './types';

const BOX_DEPTH = 5.8;
const BASE_GAIN = 5.2;
const YARDS_PER_EXTRA_BLOCKER = 1.7;
/** Receivers are smaller, so packing them in tight is not a free extra blocker. */
const RECEIVER_BLOCK = 0.7;
const BLOCK_REACH = 9;
/** The QB is slower than a back. A sneak is safer still, but never goes far. */
const KEEPER_COST = 1;
const SNEAK_COST = 0.2;
export const HANDOFF_TIME = 0.45;
const CARRIER_SPEED = 7.4;

/** The carrier's route, extended upfield so a long gain has somewhere to go. */
export function runPath(play: Play, yardsToGoal: number): Vec[] {
  const id = play.carrier!;
  const path = [play.formation.spots[id], ...(play.routes[id] ?? [])].map((v) => clampToField(v, yardsToGoal));
  const last = path[path.length - 1];
  path.push({ x: last.x, y: Math.max(last.y, yardsToGoal + END_ZONE - 2) });
  return path;
}

/** Where the path crosses the line of scrimmage, and how far the carrier runs to get there. */
function pointOfAttack(path: Vec[]): { x: number; distance: number } {
  for (let d = 0; d < pathLength(path); d += 0.25) {
    const at = pointAlong(path, d);
    if (at.y >= 0) return { x: at.x, distance: d };
  }
  return { x: path[path.length - 1].x, distance: pathLength(path) };
}

export interface RunMath {
  yards: number;
  facts: PlayFacts;
}

/** Counts blockers against defenders near the point of attack and turns the margin into yards. */
export function runMath(play: Play, call: DefenseCall, yardsToGoal: number, rng: Rng): RunMath {
  const poa = pointOfAttack(runPath(play, yardsToGoal));
  const { spots } = play.formation;

  const keeper = play.carrier === 'QB';
  const sneak = keeper && underCenter(play.formation) && poa.distance < 4;

  let blockers = 0;
  for (const id of OFFENSE_IDS) {
    if (id === play.carrier || id === 'QB') continue;
    if (id in play.routes) continue; // running a route, not blocking
    if (Math.abs(spots[id].x - poa.x) > BLOCK_REACH) continue;
    if (sneak && spots[id].y < -3) continue; // the backs are behind this one
    blockers += isSkill(id) && positionOf(play.formation, id) === 'WR' ? RECEIVER_BLOCK : 1;
  }

  let box = 0;
  for (const id of DEFENSE_IDS) {
    const at = call.look[id];
    if (at.y > BOX_DEPTH || Math.abs(at.x - poa.x) > 10) continue;
    const job = call.jobs[id].type;
    box += isLinebacker(call, id) ? (job === 'rush' ? 1.1 : job === 'zone' ? 0.8 : 1) : 1;
  }

  const slow = Math.max(0, poa.distance - 7.5);
  const blitz = call.coverage === 'manBlitz';
  const keyed = call.focus === 'run';
  const mean = BASE_GAIN + YARDS_PER_EXTRA_BLOCKER * (blockers - box) - slow * 0.32 - (sneak ? SNEAK_COST : keeper ? KEEPER_COST : 0);
  let yards = mean + bell(rng) * (sneak ? 1 : blitz ? 3 : 2);

  // Once a run gets past a blitz there is nobody left behind it.
  const breakChance = keyed ? 0.02 : blitz ? 0.09 : 0.05;
  const breakaway = yards > 2 && !sneak && rng() < breakChance;
  if (breakaway) yards += between(rng, 10, 45);

  return {
    yards: Math.max(-4, Math.min(Math.round(yards), yardsToGoal)),
    facts: { blockers: Math.round(blockers), box: Math.round(box), breakaway, slowDeveloping: slow > 5 },
  };
}

export function resolveRun(play: Play, call: DefenseCall, yardsToGoal: number, rng: Rng): PlayResult {
  const math = runMath(play, call, yardsToGoal, rng);
  const path = runPath(play, yardsToGoal);
  const touchdown = math.yards >= yardsToGoal;

  // Find where along the path the run ends. It cannot end before the deepest point.
  const total = pathLength(path);
  let start = 0;
  for (let d = 0, low = Infinity; d <= total; d += 0.2) {
    const y = pointAlong(path, d).y;
    if (y < low - 1e-6) { low = y; start = d; }
    if (y > 0) break;
  }
  const goalLine = touchdown ? yardsToGoal + 2 : math.yards;
  let stop = start;
  while (stop < total && pointAlong(path, stop).y < goalLine) stop += 0.1;
  const end = pointAlong(path, stop);

  return {
    formation: play.formation,
    outcome: 'run',
    yards: math.yards,
    touchdown,
    safety: false,
    facts: math.facts,
    ...choreograph(play, call, yardsToGoal, path, stop, end, touchdown),
  };
}

/** Draws the run the math decided on, so what you see always matches the result. */
function choreograph(
  play: Play, call: DefenseCall, yardsToGoal: number, path: Vec[], stop: number, end: Vec, touchdown: boolean,
): Pick<PlayResult, 'tracks' | 'ball'> {
  const carrier = play.carrier!;
  const { spots } = play.formation;
  const duration = Math.max(1.4, HANDOFF_TIME + stop / CARRIER_SPEED);
  const frames = Math.ceil(duration / FRAME_DT);

  const tracks = {} as Record<PlayerId, Vec[]>;
  const now = {} as Record<PlayerId, Vec>;
  for (const id of OFFENSE_IDS) now[id] = { ...spots[id] };
  for (const id of DEFENSE_IDS) now[id] = { ...call.look[id] };
  for (const id of [...OFFENSE_IDS, ...DEFENSE_IDS]) tracks[id] = [{ ...now[id] }];

  // Pair each blocker with the nearest free defender in reach.
  const blockedBy = new Map<DefenseId, OffenseId>();
  for (const id of OFFENSE_IDS) {
    if (id === carrier || id === 'QB' || id in play.routes) continue;
    const reach = isInside(play.formation, id) ? 6 : 12;
    const mark = DEFENSE_IDS
      .filter((d) => !blockedBy.has(d) && dist(now[d], now[id]) < reach)
      .sort((a, b) => dist(now[a], now[id]) - dist(now[b], now[id]))[0];
    if (mark) blockedBy.set(mark, id);
  }
  const free = DEFENSE_IDS.filter((d) => !blockedBy.has(d));
  const tackler = [...(free.length ? free : DEFENSE_IDS)].sort((a, b) => dist(now[a], end) - dist(now[b], end))[0];
  const tacklerStart = { ...now[tackler] };

  const ball: Vec[] = [{ ...now.QB }];
  for (let f = 1; f <= frames; f++) {
    const t = f / frames;
    const seconds = f * FRAME_DT;

    now[carrier] = pointAlong(path, stop * t ** 1.12);
    for (const id of Object.keys(play.routes) as SkillId[]) {
      if (id !== carrier) now[id] = pointAlong([spots[id], ...play.routes[id]!], Math.max(0, seconds - 0.1) * 7.5);
    }
    if (carrier !== 'QB') now.QB = mix(spots.QB, { x: spots.QB.x + 1.5, y: underCenter(play.formation) ? -4.6 : -6.5 }, Math.min(1, t * 1.5));

    for (const id of DEFENSE_IDS) {
      if (id === tackler) continue;
      const blocker = blockedBy.get(id);
      const speed = blocker ? 1.1 : 5.4;
      const next = moveToward(now[id], now[carrier], speed * FRAME_DT);
      // Everyone but the tackler stays off the carrier.
      if (dist(next, now[carrier]) > 1.7) now[id] = next;
      if (blocker) {
        const spot = mix(now[id], now[carrier], Math.min(0.5, 1.2 / Math.max(1.2, dist(now[id], now[carrier]))));
        now[blocker] = moveToward(now[blocker], spot, 6 * FRAME_DT);
      }
    }
    const gap = touchdown ? 2.6 : 0.9;
    const arrival = { x: end.x + (tacklerStart.x < end.x ? -gap : gap) * 0.7, y: end.y + (touchdown ? -gap : gap * 0.7) };
    now[tackler] = mix(tacklerStart, arrival, t ** 1.4);

    for (const id of [...OFFENSE_IDS, ...DEFENSE_IDS]) tracks[id].push(clampToField(now[id], yardsToGoal));
    const handed = carrier === 'QB' ? 1 : Math.min(1, seconds / HANDOFF_TIME);
    ball.push(handed < 1
      ? { x: lerp(now.QB.x, now[carrier].x, handed ** 2), y: lerp(now.QB.y, now[carrier].y, handed ** 2) }
      : { ...now[carrier] });
  }
  return { tracks, ball };
}
