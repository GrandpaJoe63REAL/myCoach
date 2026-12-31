import { END_ZONE, FIELD_WIDTH, FRAME_DT } from '../constants';
import { isLinebacker } from '../alignment';
import { DEFENSE_IDS } from '../defense';
import { BALL_X, isSkill, OFFENSE_IDS, positionOf, underCenter } from '../formations';
import { clamp, dist, mix, pathLength, pointAlong } from '../geometry';
import type { DefenseCall, DefenseId, OffenseId, Play, PlayerId, SkillId, Vec } from '../types';
import { planBlocks } from './schemes';
import { steer, Trench, type Foe, type Mover, type SnapLuck } from './trench';
import { SchemeFamily, type Protection } from './types';

const RUN_SHED = 0.55;
/** Linebackers come downhill under control until the runner commits to a hole. */
const FILL_PACE = 0.42;
/** Linemen feel for the block before they chase anything. */
const CHARGE_PACE = 0.6;
/** An edge defender nobody blocks squeezes down and waits, in case it is a trick. */
const EDGE_PACE = 0.3;
const HANDOFF = 0.45;
/** Nobody can be tackled before the ball is theirs. */
const LIVE_FROM = 0.55;
const MAX_SECONDS = 13;
const TOP_SPEED = { QB: 6.2, RB: 7.6, FB: 6.7, TE: 6.9, WR: 8 };
const CHASE: Record<DefenseId, number> = {
  DE1: 5.7, DT1: 5, DT2: 5, DE2: 5.7, WLB: 6.8, MLB: 6.7, SLB: 6.7, CB1: 7.9, CB2: 7.9, FS: 7.8, SS: 7.6,
};
const TACKLE_REACH = 0.85;
/** A blocked defender only gets an arm on someone who runs right past him. */
const ARM_REACH = 0.65;
/** Backs slow down to let pullers get in front. */
const PATIENCE: Partial<Record<SchemeFamily, number>> = { Power: 0.8, Counter: 0.8, Track: 0.62 };
/** Wider than this is a run around the end. */
const WIDE = 5.5;
/** Closer than this is a run up the middle. */
const MIDDLE = 1.6;
const STRAIGHT = new Set([SchemeFamily.InsideZone, SchemeFamily.Duo, SchemeFamily.Base]);
const PULLS = new Set([SchemeFamily.Power, SchemeFamily.Counter, SchemeFamily.Track]);
/** How much sooner the defense reads a run whose blocking goes somewhere else. */
const GIVEAWAY = 0.4;
const LANES = [-2.7, -1.8, -0.9, 0, 0.9, 1.8, 2.7];

export interface RunFilm {
  tracks: Record<PlayerId, Vec[]>;
  carrier: Vec[];
  end: Vec;
  touchdown: boolean;
  outOfBounds: boolean;
  tackler: DefenseId | null;
  /** How the tackler got there: nobody blocked him, he beat a block, or he reached out from one. */
  how: 'unblocked' | 'beat' | 'reached' | null;
  beat: OffenseId | null;
  brokenTackles: number;
  /** Double teams that got a blocker up to a linebacker. */
  climbs: number;
}

/** Where a run crosses the line, and how far the carrier goes to get there. */
export function pointOfAttack(path: Vec[]): { x: number; distance: number } {
  const total = pathLength(path);
  for (let d = 0; d < total; d += 0.25) {
    const at = pointAlong(path, d);
    if (at.y >= 0) return { x: at.x, distance: d };
  }
  return { x: path[path.length - 1].x, distance: total };
}

export const planRun = (play: Play, call: DefenseCall, path: Vec[]): Protection => planBlocks(play, call.look, { x: pointOfAttack(path).x, y: 0 });

/** Runs the play until the carrier is down, out of bounds or in the end zone. */
export function simulateRun(play: Play, call: DefenseCall, path: Vec[], yardsToGoal: number, luck: SnapLuck, protection = planRun(play, call, path)): RunFilm {
  const f = play.formation;
  const id = play.carrier!;
  const sneak = id === 'QB' && underCenter(f) && pointOfAttack(path).distance < 4;
  const trench = new Trench(f, call, protection, luck, false, DEFENSE_IDS, RUN_SHED);
  const runner: Mover = { at: { ...path[0] }, v: { x: 0, y: 0 } };
  const tracks = Object.fromEntries([...OFFENSE_IDS, ...DEFENSE_IDS].map((p) => [p, [] as Vec[]])) as Record<PlayerId, Vec[]>;
  const others = {} as Record<SkillId, Vec>;
  for (const o of OFFENSE_IDS) if (isSkill(o)) others[o] = { ...f.spots[o] };
  const missed = new Map<DefenseId, number>();
  const top = sneak ? 3.9 : TOP_SPEED[positionOf(f, id)];
  const holeX = pointOfAttack(path).x;
  const { edge } = protection.read;
  const wide = Math.abs(holeX - BALL_X);
  const giveaway = misfit(protection.scheme, wide);
  const reads = readTimes(play, call, protection.scheme, luck, giveaway);
  const pullers = protection.plans.some((b) => b.job === 'pull' || b.job === 'lead');
  // Linebackers can run with a wide play. Pullers and lead backs make them wait and sort it out.
  const stretch = pullers ? FILL_PACE : Math.min(0.9, FILL_PACE + Math.max(0, wide - WIDE) * 0.16);

  const film: RunFilm = {
    tracks, carrier: [], end: runner.at, touchdown: false, outOfBounds: false, tackler: null, how: null, beat: null, brokenTackles: 0, climbs: 0,
  };
  const record = () => {
    for (const p of OFFENSE_IDS) {
      const at = p === id ? runner.at : trench.agents.get(p)?.at ?? others[p as SkillId];
      tracks[p].push({ ...at });
    }
    for (const d of DEFENSE_IDS) tracks[d].push({ ...trench.foes.get(d)!.at });
    film.carrier.push({ ...runner.at });
  };
  record();

  let along = 0;
  let lane = 0;
  let stumble = 0;
  for (let frame = 1; frame <= MAX_SECONDS / FRAME_DT; frame++) {
    const t = frame * FRAME_DT;

    // 1. Everyone who isn't blocking or tackling.
    for (const o of Object.keys(play.routes) as SkillId[]) {
      if (o !== id) others[o] = pointAlong([f.spots[o], ...play.routes[o]!], Math.max(0, t - 0.1) * 7.5);
    }
    if (id !== 'QB') others.QB = mix(f.spots.QB, { x: f.spots.QB.x + (holeX > f.spots.QB.x ? -1.5 : 1.5), y: underCenter(f) ? -4.6 : -6.5 }, Math.min(1, t / 1.2));

    // 2. The defense reads the play and goes to the ball, through whoever is blocking it.
    for (const foe of trench.foes.values()) {
      const stunned = (missed.get(foe.id) ?? -1) > t;
      const committed = runner.at.y > -1.2;
      const patient = committed || foe.blockers.length ? 1
        : foe.id === edge.playside || foe.id === edge.backside ? EDGE_PACE
        : foe.id.startsWith('D') && t < reads[foe.id] ? CHARGE_PACE
        : foe.id.startsWith('D') || call.jobs[foe.id].type === 'rush' ? 0.72 : stretch;
      foe.speed = CHASE[foe.id] * 0.96 * (stunned ? 0.15 : patient + (1 - patient) * giveaway) * Math.min(1, 0.45 + t * 1.4);
      foe.goal = pursue(foe, play, call, runner, t, reads[foe.id], holeX, others, yardsToGoal);
    }
    trench.step(runner);

    // 3. The carrier follows his path to the hole, then runs to daylight.
    while (along < 400 && dist(pointAlong(path, along), runner.at) < 1.5) along += 0.15;
    const aim = pointAlong(path, along);
    const crowd = [...trench.foes.values()].some((d) => dist(d.at, runner.at) < 1.5);
    const pace = runner.at.y < -1.5 ? PATIENCE[protection.scheme] ?? 1 : 1;
    const speed = top * luck.runner * pace * (stumble > t ? 0.55 : crowd ? 0.78 : 1);
    if (runner.at.y < 2.5) {
      if (runner.at.y > -4 && t > HANDOFF && !sneak) lane = bestLane(trench, runner, path, along, lane);
      const goal = runner.at.y > -2.5 ? { x: aim.x + lane, y: aim.y } : { x: aim.x + lane * 0.5, y: aim.y };
      steer(runner, ahead(runner.at, goal), speed, 13);
    } else steer(runner, openField(trench, runner, aim, missed, t), speed, 13);
    runner.at = { x: clamp(runner.at.x, 0.5, FIELD_WIDTH - 0.5), y: clamp(runner.at.y, -13.5, yardsToGoal + END_ZONE - 1) };
    record();

    // 4. Who gets to him?
    if (runner.at.y >= yardsToGoal) { film.touchdown = true; break; }
    if (runner.at.x <= 0.8 || runner.at.x >= FIELD_WIDTH - 0.8) { film.outOfBounds = true; break; }
    if (t < LIVE_FROM) continue;
    const hit = [...trench.foes.values()]
      .filter((d) => (missed.get(d.id) ?? -1) <= t && dist(d.at, runner.at) < (d.blockers.length ? ARM_REACH : TACKLE_REACH))
      .sort((a, b) => dist(a.at, runner.at) - dist(b.at, runner.at));
    let down = false;
    for (const d of hit) {
      if (missed.has(d.id) || luck.tackle[d.id] > missChance(d, call, sneak)) {
        film.tackler = d.id;
        film.how = d.blockers.length ? 'reached' : d.shedFrom ? 'beat' : 'unblocked';
        film.beat = d.blockers[0] ?? d.shedFrom;
        down = true;
        break;
      }
      missed.set(d.id, t + 0.9);
      stumble = t + 0.35;
      film.brokenTackles++;
    }
    if (down) break;
  }

  finish(film, trench, runner, yardsToGoal, record);
  film.end = { ...runner.at };
  film.climbs = trench.events.filter((e) => e.state === 'STATE_CLIMB_TRIGGER').length;
  return film;
}

function missChance(d: Foe, call: DefenseCall, sneak: boolean): number {
  if (sneak) return d.blockers.length ? 0.6 : 0.1;
  const base = d.blockers.length ? 0.72 : d.id.startsWith('D') || isLinebacker(call, d.id) ? 0.33 : 0.42;
  return call.focus === 'run' ? base * 0.8 : base;
}

/** A tackled runner falls forward. A scorer runs a few steps into the end zone. */
function finish(film: RunFilm, trench: Trench, runner: Mover, yardsToGoal: number, record: () => void) {
  const speed = Math.hypot(runner.v.x, runner.v.y) || 1;
  const steps = film.touchdown ? 5 : film.tackler ? 3 : 0;
  const reach = film.touchdown ? 1.8 : 0.25 + speed * 0.07;
  for (let i = 0; i < steps; i++) {
    const move = { x: (runner.v.x / speed) * (reach / steps), y: ((film.touchdown ? speed : runner.v.y) / speed) * (reach / steps) };
    runner.at = { x: clamp(runner.at.x + move.x, 0.8, FIELD_WIDTH - 0.8), y: runner.at.y + move.y };
    if (film.tackler) {
      const d = trench.foes.get(film.tackler)!;
      d.at = { x: d.at.x + move.x, y: d.at.y + move.y };
    }
    record();
  }
  if (!film.touchdown && runner.at.y >= yardsToGoal) film.touchdown = true;
}

/**
 * From 0 to 1, how badly the blocking fits where the run is going. Straight-ahead blocking leaves nobody
 * to lead a run outside, and pullers have nowhere to go on a run up the middle. The defense reads both early.
 */
function misfit(scheme: SchemeFamily, wide: number): number {
  if (STRAIGHT.has(scheme)) return clamp((wide - MIDDLE) / 2.6, 0, 1);
  if (PULLS.has(scheme)) return clamp((MIDDLE - wide) / MIDDLE, 0, 1);
  return 0;
}

/** Seconds before each defender knows it's a run and where it is going. */
function readTimes(play: Play, call: DefenseCall, scheme: SchemeFamily, luck: SnapLuck, giveaway: number): Record<DefenseId, number> {
  const keyed = call.focus === 'run';
  // Counters start the wrong way, and draws look like a pass.
  const fooled = scheme === SchemeFamily.Counter ? 0.3 : play.carrier === 'QB' && !underCenter(play.formation) ? 0.2 : 0;
  return Object.fromEntries(DEFENSE_IDS.map((id) => {
    const job = call.jobs[id];
    const base = id.startsWith('D') ? 0.3 : isLinebacker(call, id) ? 0.54 : job.type === 'zone' && job.deep ? 0.95 : 0.65;
    const slow = id.startsWith('D') ? fooled * 0.4 : fooled;
    // Zone droppers take a step back first. Rushers are already on the way in.
    const drop = job.type === 'zone' ? 0.08 : job.type === 'rush' ? -0.1 : 0;
    const soft = call.coverage === 'prevent' ? 0.25 : call.focus && !keyed ? 0.12 : 0;
    return [id, Math.max(0.15, (base + slow + drop + soft) * (keyed ? 0.62 : 1) * (1 - GIVEAWAY * giveaway) + luck.read[id])];
  })) as Record<DefenseId, number>;
}

function pursue(
  foe: Foe, play: Play, call: DefenseCall, runner: Mover, t: number, read: number, holeX: number, others: Record<SkillId, Vec>, yardsToGoal: number,
): Vec {
  const job = call.jobs[foe.id];
  const from = call.look[foe.id];
  const lineman = foe.id.startsWith('D');
  // A defender in man runs with his receiver until he sees the ball is gone.
  if (job.type === 'man' && job.on in play.routes && job.on !== play.carrier && t < read + 0.35) return others[job.on];
  if (t < read) {
    if (job.type === 'rush') return { x: from.x, y: lineman ? -0.6 : -2 };
    return lineman ? { x: from.x, y: 0 } : { x: from.x, y: from.y - (from.y < 6.6 ? 0.3 : 0) };
  }
  const gap = dist(foe.at, runner.at);
  const lead = clamp(gap / 8, 0, 1.1);
  const aim = { x: runner.at.x + runner.v.x * lead, y: runner.at.y + runner.v.y * lead };
  if (lineman) return aim;

  const deep = from.y > 8 || (job.type === 'zone' && job.deep);
  if (runner.at.y < -0.5 && job.type !== 'rush') {
    // Linebackers fill the hole he is running to, and don't run past it.
    if (deep) return { x: foe.at.x + (aim.x - foe.at.x) * 0.5, y: Math.max(6, foe.at.y - 2.5) };
    const spill = clamp((aim.x - holeX) * 0.5, -2, 2);
    return { x: holeX + spill + clamp(from.x - holeX, -1.5, 1.5) * 0.6, y: Math.max(1.4, aim.y) };
  }
  // The last line of defense keeps the runner in front.
  if (deep && gap > 4 && foe.at.y > runner.at.y) return { x: aim.x, y: Math.min(Math.max(aim.y, runner.at.y + 3), yardsToGoal + 2) };
  return aim;
}

/** Scores the gaps near the path and picks the most open one. Backs don't change their mind for nothing. */
function bestLane(trench: Trench, runner: Mover, path: Vec[], along: number, current: number): number {
  const through = pointAlong(path, along + 1);
  let best = current;
  let bestCost = Infinity;
  for (const lane of LANES) {
    const x = through.x + lane;
    let cost = Math.abs(lane) * 0.42 + Math.abs(lane - current) * 0.35;
    for (const d of trench.foes.values()) {
      const dy = d.at.y - runner.at.y;
      if (dy < -0.6 || dy > 5) continue;
      const dx = Math.abs(d.at.x + d.v.x * 0.15 - x);
      if (dx < 1.8) cost += (1.8 - dx) * (d.blockers.length ? 0.9 : 2.4) * (dy < 3 ? 1 : 0.6);
    }
    for (const a of trench.agents.values()) {
      const dy = a.at.y - runner.at.y;
      if (dy <= 0 || dy > 3 || Math.abs(a.at.x - x) > 0.9) continue;
      // Bodies in a pile are in the way. A lead blocker is worth following.
      cost += a.engaged ? 0.45 : -0.5;
    }
    if (cost < bestCost - 1e-9) { best = lane; bestCost = cost; }
  }
  return best;
}

/** Never lets the aim fall behind him once he is going upfield. */
const ahead = (at: Vec, goal: Vec): Vec => (dist(at, goal) > 0.8 ? goal : { x: goal.x, y: goal.y + 1.5 });

/** Past the line: keep going upfield, and bend away from the closest man who can make the tackle. */
function openField(trench: Trench, runner: Mover, aim: Vec, missed: Map<DefenseId, number>, t: number): Vec {
  let dx = clamp((aim.x - runner.at.x) * 0.35, -0.8, 0.8);
  let near = Infinity;
  for (const d of trench.foes.values()) {
    if (d.blockers.length || (missed.get(d.id) ?? -1) > t || d.at.y < runner.at.y - 0.5) continue;
    const gap = dist(d.at, runner.at);
    if (gap < 5.5 && gap < near) {
      near = gap;
      dx = (runner.at.x >= d.at.x ? 1 : -1) * 0.75;
    }
  }
  if (runner.at.x < 3.5) dx = Math.max(dx, 0.15);
  if (runner.at.x > FIELD_WIDTH - 3.5) dx = Math.min(dx, -0.15);
  return { x: runner.at.x + dx * 3, y: runner.at.y + 3 };
}
