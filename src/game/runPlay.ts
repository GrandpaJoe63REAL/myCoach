import { END_ZONE, FRAME_DT } from './constants';
import { isLinebacker } from './alignment';
import { DEFENSE_IDS } from './defense';
import { isSkill, positionOf } from './formations';
import { clampToField, lerp } from './geometry';
import type { BlockPlan } from './line/types';
import { planRun, pointOfAttack, simulateRun } from './line/runGame';
import { rollSnap } from './line/trench';
import type { Rng } from './rng';
import type { DefenseCall, Play, PlayResult, Vec } from './types';

const BOX_DEPTH = 5.8;
/** Receivers are smaller, so packing them in tight is not a free extra blocker. */
const RECEIVER_BLOCK = 0.7;
const BLOCK_REACH = 9;
const BREAKAWAY = 15;
export const HANDOFF_TIME = 0.45;

/** The carrier's route, extended upfield so a long gain has somewhere to go. */
export function runPath(play: Play, yardsToGoal: number): Vec[] {
  const id = play.carrier!;
  const path = [play.formation.spots[id], ...(play.routes[id] ?? [])].map((v) => clampToField(v, yardsToGoal));
  const last = path[path.length - 1];
  path.push({ x: last.x, y: Math.max(last.y, yardsToGoal + END_ZONE - 2) });
  return path;
}

/** Counts blockers and defenders near the hole, and blockers who pull to it. It explains a run, but the blocking decides it. */
export function countBox(play: Play, call: DefenseCall, holeX: number, plans: BlockPlan[]): { blockers: number; box: number } {
  const { spots } = play.formation;
  const blockers = plans.filter((p) => p.path.length > 0 || Math.abs(spots[p.id].x - holeX) <= BLOCK_REACH)
    .reduce((sum, { id }) => sum + (isSkill(id) && positionOf(play.formation, id) === 'WR' ? RECEIVER_BLOCK : 1), 0);
  const box = DEFENSE_IDS.filter((id) => call.look[id].y <= BOX_DEPTH && Math.abs(call.look[id].x - holeX) <= 10)
    .reduce((sum, id) => sum + (isLinebacker(call, id) && call.jobs[id].type === 'zone' ? 0.8 : 1), 0);
  return { blockers: Math.round(blockers), box: Math.round(box) };
}

export function resolveRun(play: Play, call: DefenseCall, yardsToGoal: number, rng: Rng): PlayResult {
  const path = runPath(play, yardsToGoal);
  const hole = pointOfAttack(path);
  const protection = planRun(play, call, path);
  const film = simulateRun(play, call, path, yardsToGoal, rollSnap(call, rng), protection);

  const ballOn = 100 - yardsToGoal;
  const raw = film.touchdown ? yardsToGoal : Math.min(Math.round(film.end.y), yardsToGoal - 1);
  const safety = ballOn + raw <= 0;
  const yards = safety ? -ballOn : raw + 0; // never -0, which a saved game would not keep

  const ball = film.carrier.map((at, frame) => {
    const handed = play.carrier === 'QB' ? 1 : Math.min(1, (frame * FRAME_DT) / HANDOFF_TIME) ** 2;
    const qb = film.tracks.QB[frame];
    return { x: lerp(qb.x, at.x, handed), y: lerp(qb.y, at.y, handed) };
  });
  return {
    formation: play.formation, outcome: 'run', yards, touchdown: film.touchdown, safety,
    facts: {
      ...countBox(play, call, hole.x, protection.plans), scheme: protection.scheme, front: protection.read.front,
      breakaway: yards >= BREAKAWAY, slowDeveloping: hole.distance > 12.5, outOfBounds: film.outOfBounds || undefined,
      tackler: film.tackler ?? undefined, freed: film.how ?? undefined, beat: film.beat ?? undefined,
      brokenTackles: film.brokenTackles, climbs: film.climbs,
    },
    tracks: film.tracks, ball,
  };
}
