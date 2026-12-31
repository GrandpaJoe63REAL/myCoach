import { END_ZONE } from './constants';
import { COVERAGES, DEFENSE_IDS, DEFENSE_LABEL, DEFENSE_NAME } from './defense';
import { BALL_X, BASE_FORMATION, isBack, isInside, lineEdges, positionOf, RECEIVER_IDS } from './formations';
import { clamp, dist } from './geometry';
import { Front } from './line/types';
import type { Assignment, CoverageId, DefenseCall, DefenseId, Formation, SkillId, Vec } from './types';

/*
 * Coverages are written against Shotgun Doubles. This file bends one to fit any other formation:
 * man defenders find their man, zones slide toward the crowd, linebackers walk out over slot
 * receivers, and safeties come down when the offense packs in extra blockers.
 * Against Shotgun Doubles nothing moves.
 */

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const centerOf = (f: Formation) => mean(RECEIVER_IDS.map((id) => f.spots[id].x));
const BASE_CENTER = centerOf(BASE_FORMATION);
const BASE_BODIES = 2;

interface Read {
  /** Players split out on each side, from the outside in. */
  left: SkillId[];
  right: SkillId[];
  /** Backs and tight ends in close, who could all block. */
  bodies: number;
  /** How far the crowd has moved right of where it is in Shotgun Doubles. */
  lean: number;
  /** How far the middle of the line has moved from the ball. */
  front: number;
}

function read(f: Formation): Read {
  const x = (id: SkillId) => f.spots[id].x;
  const split = RECEIVER_IDS.filter((id) => !isInside(f, id));
  const line = lineEdges(f);
  return {
    left: split.filter((id) => x(id) < BALL_X).sort((a, b) => x(a) - x(b)),
    right: split.filter((id) => x(id) >= BALL_X).sort((a, b) => x(b) - x(a)),
    bodies: RECEIVER_IDS.length - split.length,
    lean: clamp((centerOf(f) - BASE_CENTER) * 0.5, -6, 6),
    front: Math.round(((line.left + line.right) / 2 - BALL_X) * 100) / 100,
  };
}

/** Four receivers bring in a fifth defensive back, and five bring in a sixth. */
export function substitutes(f: Formation): DefenseId[] {
  const receivers = RECEIVER_IDS.filter((id) => positionOf(f, id) === 'WR').length;
  return receivers >= 5 ? ['SLB', 'WLB'] : receivers === 4 ? ['SLB'] : [];
}

const isBacker = (id: DefenseId, subs: DefenseId[]) => id.endsWith('LB') && !subs.includes(id);

/** How badly a defender fits a target, in yards of walking he would do to avoid it. */
function mismatch(id: DefenseId, target: SkillId, f: Formation, subs: DefenseId[]): number {
  const position = positionOf(f, target);
  if (isBacker(id, subs)) return position === 'WR' ? 14 : 0;
  if (position === 'WR') return 0;
  return id.startsWith('CB') ? 8 : 4;
}

/** Gives every man defender the target that suits the whole defense best. */
function matchUp(coverage: CoverageId, f: Formation, subs: DefenseId[]): Partial<Record<DefenseId, SkillId>> {
  const { align, jobs } = COVERAGES[coverage];
  const defenders = DEFENSE_IDS.filter((id) => jobs[id].type === 'man');
  let best: SkillId[] = [];
  let bestCost = Infinity;
  const search = (chosen: SkillId[], cost: number) => {
    if (cost >= bestCost) return;
    const id = defenders[chosen.length];
    if (!id) {
      best = chosen;
      bestCost = cost;
      return;
    }
    for (const target of RECEIVER_IDS) {
      if (chosen.includes(target)) continue;
      search([...chosen, target], cost + Math.abs(align[id].x - f.spots[target].x) + mismatch(id, target, f, subs));
    }
  };
  search([], 0);
  return Object.fromEntries(defenders.map((id, i) => [id, best[i]]));
}

function assign(coverage: CoverageId, f: Formation, r: Read, subs: DefenseId[]): Record<DefenseId, Assignment> {
  const marks = matchUp(coverage, f, subs);
  return Object.fromEntries(DEFENSE_IDS.map((id): [DefenseId, Assignment] => {
    const job = COVERAGES[coverage].jobs[id];
    if (job.type === 'man') return [id, { type: 'man', on: marks[id]! }];
    if (job.type === 'rush' || r.lean === 0) return [id, job];
    const slide = r.lean * (job.deep ? 0.6 : 1);
    // Zones that reach a sideline still do.
    return [id, { ...job, x: job.x + slide, x0: job.x0 > 0 ? job.x0 + slide : 0, x1: job.x1 < 53 ? job.x1 + slide : job.x1 }];
  })) as Record<DefenseId, Assignment>;
}

/** Where everyone stands before the snap. */
function place(coverage: CoverageId, f: Formation, r: Read, jobs: Record<DefenseId, Assignment>, subs: DefenseId[]): Record<DefenseId, Vec> {
  const { align, shell, jobs: baseJobs } = COVERAGES[coverage];
  const at = Object.fromEntries(DEFENSE_IDS.map((id) => [id, { ...align[id] }])) as Record<DefenseId, Vec>;
  const x = (id: SkillId) => f.spots[id].x;
  const base = (id: SkillId) => BASE_FORMATION.spots[id];
  const crowded = r.bodies > BASE_BODIES && shell !== 'prevent';
  // In one-high looks the strong safety already covers a slot receiver.
  const overhang = jobs.SS.type === 'zone' && align.SS.y < 9;
  const slots = { left: r.left.slice(1), right: r.right.slice(1) };
  const safetyTakes = !overhang ? null : slots.left.length ? 'left' : slots.right.length ? 'right' : null;

  for (const id of DEFENSE_IDS) {
    const job = jobs[id];
    const spot = at[id];
    if (id.startsWith('D')) {
      spot.x += r.front;
      continue;
    }
    if (job.type === 'man') {
      const mark = f.spots[job.on];
      const was = baseJobs[id];
      const unmoved = was.type === 'man' && was.on === job.on && dist(mark, base(job.on)) < 0.01;
      if (unmoved && !crowded) continue;
      const inward = mark.x < BALL_X ? 1 : -1;
      if (!isInside(f, job.on)) spot.x = mark.x + 0.5 * inward;
      else {
        // Backs and tight ends are met at linebacker depth, which puts this defender in the box.
        spot.x = isBack(f, job.on) ? (Math.abs(spot.x - mark.x) < 5 ? spot.x : mark.x) : mark.x + 1.2 * inward;
        spot.y = Math.min(spot.y, id.startsWith('CB') ? 4 : 5.2);
      }
      continue;
    }

    if (id === 'CB1' || id === 'CB2') {
      const widest = (id === 'CB1' ? r.left : r.right)[0];
      if (widest) spot.x += x(widest) - base(id === 'CB1' ? 'X' : 'Z').x;
      else {
        // Nobody to cover out here, so he plays the edge.
        spot.x = BALL_X + r.front + (id === 'CB1' ? -8.4 : 8.4);
        if (shell !== 'prevent') spot.y = Math.min(spot.y, 5);
      }
    } else if (id === 'SS' && overhang) {
      if (safetyTakes) spot.x = x(slots[safetyTakes][0]) + (safetyTakes === 'left' ? 1 : -1);
      else spot.x = BALL_X + r.front + (r.lean >= 0 ? 7 : -7);
    } else if (id === 'FS' || id === 'SS') spot.x += r.lean * 0.6;
    else if (id === 'WLB') {
      const slot = slots.left[0];
      spot.x = slot ? spot.x + (x(slot) - base('H').x) * 0.34 : 22 + r.front;
    } else if (id === 'SLB') {
      const slot = safetyTakes === 'right' ? slots.right[1] : slots.right[0];
      if (!slot) spot.x += r.front;
      else spot.x = 30.3 + (x(slot) - 30.3) * (subs.includes(id) ? 0.85 : 0.5); // an extra back plays right over him
    } else {
      spot.x += r.front;
      if (slots.left.length > 1) spot.x -= 2.5;
      else if (slots.right.length > (safetyTakes === 'right' ? 2 : 1)) spot.x += 2.5;
    }
  }

  // Extra blockers bring a safety down to even the numbers.
  if (crowded && jobs.SS.type === 'zone' && at.SS.y > 5.6 - 0.01) {
    at.SS = { x: overhang ? at.SS.x : BALL_X + r.front + (r.lean >= 0 ? 7 : -7), y: 5.4 };
    if (overhang && safetyTakes) at.SS.x = clamp(at.SS.x, BALL_X - 9, BALL_X + 9);
  }
  if (r.bodies !== BASE_BODIES || r.lean !== 0 || r.front !== 0) spread(at);
  return at;
}

/** Moves the line into a three or five man front. Even fronts are what the coverages already draw. */
function setFront(at: Record<DefenseId, Vec>, front: Front, middle: number) {
  if (front === Front.Odd) {
    // A nose on the center, ends on the tackles, and one end standing up outside.
    at.DE1 = { x: middle - 4, y: 1 };
    at.DT1 = { x: middle, y: 0.9 };
    at.DT2 = { x: middle + 4, y: 1 };
    at.DE2 = { x: middle + 6.6, y: 1.6 };
  } else if (front === Front.Bear) {
    // Both guards and the center are covered.
    at.DT1 = { x: middle - 2.2, y: 0.9 };
    at.MLB = { x: middle, y: 1 };
    at.DT2 = { x: middle + 2.2, y: 0.9 };
  }
}

/** Nudges defenders apart when two were sent to the same spot. */
function spread(at: Record<DefenseId, Vec>) {
  for (let pass = 0; pass < 12; pass++) {
    let moved = false;
    for (const a of DEFENSE_IDS) for (const b of DEFENSE_IDS) {
      if (a >= b || dist(at[a], at[b]) >= 1.7) continue;
      const left = at[a].x <= at[b].x ? a : b;
      at[left].x -= 0.3;
      at[left === a ? b : a].x += 0.3;
      moved = true;
    }
    if (!moved) return;
  }
}

/** Sets the defense against a formation. The coverage was already chosen, so this never peeks at the play. */
export function lineUp(call: DefenseCall, f: Formation, yardsToGoal: number): DefenseCall {
  const r = read(f);
  const subs = substitutes(f);
  const jobs = assign(call.coverage, f, r, subs);
  const look = place(call.shown, f, r, call.shown === call.coverage ? jobs : assign(call.shown, f, r, subs), subs);

  if (call.focus === 'run' && call.coverage !== 'prevent') {
    // Someone extra comes down. If the strong safety is already there, the free safety does.
    const extra: DefenseId = look.SS.y <= 5.6 && r.bodies > BASE_BODIES ? 'FS' : 'SS';
    look[extra] = { x: look[extra].x < 26 ? 19 : 36, y: Math.min(5.6, look[extra].y) };
  }
  if (call.front !== Front.Even) {
    setFront(look, call.front, BALL_X + r.front);
    spread(look);
  }
  for (const id of DEFENSE_IDS) look[id].y = Math.min(look[id].y, yardsToGoal + END_ZONE - 2);
  return { ...call, jobs, look, subs };
}

export function makeCall(
  coverage: CoverageId, yardsToGoal: number, over: Partial<Pick<DefenseCall, 'shown' | 'focus' | 'front'>> = {}, f = BASE_FORMATION,
): DefenseCall {
  const shown = over.shown ?? coverage;
  return lineUp({
    coverage, shown, focus: over.focus ?? null, disguised: shown !== coverage, lookShell: COVERAGES[shown].shell,
    jobs: COVERAGES[coverage].jobs, look: COVERAGES[shown].align, subs: [], front: over.front ?? Front.Even,
  }, f, yardsToGoal);
}

export const isLinebacker = (call: DefenseCall, id: DefenseId) => isBacker(id, call.subs);
export const defenderLabel = (call: DefenseCall | null, id: DefenseId) => (call?.subs.includes(id) ? (id === 'SLB' ? 'N' : 'D') : DEFENSE_LABEL[id]);
export const defenderName = (call: DefenseCall, id: DefenseId) =>
  (call.subs.includes(id) ? (id === 'SLB' ? 'the nickel back' : 'the dime back') : DEFENSE_NAME[id]);
