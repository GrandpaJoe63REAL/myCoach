import { END_ZONE, FIELD_WIDTH, FRAME_DT } from './constants';
import { isLinebacker } from './alignment';
import { DEFENSE_IDS } from './defense';
import { clamp, clampToField, dist, lerp, mix, moveToward, pointAlong, turnAngle } from './geometry';
import {
  BASE_FORMATION, isSkill, OFFENSE_IDS, positionOf, RECEIVER_IDS as RECEIVERS, underCenter,
} from './formations';
import { progression } from './progression';
import { protect, type PassProtection } from './line/passPro';
import { rollSnap } from './line/trench';
import { bell, between, type Rng } from './rng';
import type { DefenseCall, DefenseId, Formation, OffenseId, Play, PlayerId, PlayFacts, PlayResult, Position, SkillId, Vec } from './types';

const LAST_THROW = 4;
/** Quick-game throws are timed to the QB's drop, so the ball comes out by now. */
const QUICK_THROW = 2;
/** How long the QB looks at each read once the route has developed, before he moves on. */
const LOOK_TIME = 0.3;
/** Yards of space a receiver needs for the QB to throw. An alert is worth a tighter throw. */
const OPEN = 2;
const ALERT_OPEN = 1.4;
const SPEED: Record<PlayerId, number> = {
  QB: 6, RB: 7.8, X: 8.6, H: 8.4, Z: 8.6, TE: 7.6, LT: 5, LG: 5, C: 5, RG: 5, RT: 5,
  DE1: 5.6, DT1: 5, DT2: 5, DE2: 5.6, WLB: 7, MLB: 6.9, SLB: 6.9, CB1: 8.6, CB2: 8.6, FS: 8.3, SS: 8,
};
/** Once the ball is out, defenders need a moment to react and then close at part of full speed. */
const REACTION = 0.25;
const BREAK_SPEED = 0.8;
/** Speed of a player whose package puts a different position in the slot. */
const POSITION_SPEED: Record<Position, number> = { QB: 6, RB: 7.8, FB: 7, TE: 7.5, WR: 8.4 };
const EXTRA_BACK_SPEED = 8.4;

function speedOf(f: Formation, id: SkillId): number {
  const position = positionOf(f, id);
  return position === positionOf(BASE_FORMATION, id) ? SPEED[id] : POSITION_SPEED[position];
}
const defenderSpeed = (call: DefenseCall, id: DefenseId) => (call.subs.includes(id) ? EXTRA_BACK_SPEED : SPEED[id]);
/** Who a screen is for: the back, or whoever is the only one with a route. */
function screenTarget(play: Play): SkillId {
  const out = Object.keys(play.routes) as SkillId[];
  return out.length === 1 ? out[0] : 'RB';
}

type Spots = Record<PlayerId, Vec>;

interface Runner {
  path: Vec[];
  /** Position at each frame, worked out up front because routes do not react to the defense. */
  at: Vec[];
  readyAt: number;
}

/** Runs a route with acceleration, slowing at sharp cuts. */
export function runRoute(f: Formation, id: SkillId, waypoints: Vec[], yardsToGoal: number, seconds: number): Runner {
  const top = speedOf(f, id);
  const path = [f.spots[id], ...waypoints].map((v) => clampToField(v, yardsToGoal));
  const at: Vec[] = [{ ...path[0] }];
  let pos = path[0];
  let speed = 0;
  let next = 1;
  let travelled = 0;
  let readyAt = -1;
  let lastCut = 0;
  for (let i = 1; i < path.length - 1; i++) if (turnAngle(path, i) > 30) lastCut = i;

  for (let frame = 1; frame <= seconds / FRAME_DT; frame++) {
    speed = Math.min(top, speed + 18 * FRAME_DT);
    let step = speed * FRAME_DT;
    while (step > 0 && next < path.length) {
      const left = dist(pos, path[next]);
      if (left > step) {
        pos = moveToward(pos, path[next], step);
        travelled += step;
        step = 0;
      } else {
        pos = { ...path[next] };
        travelled += left;
        step -= left;
        const angle = turnAngle(path, next);
        if (angle > 30) {
          speed *= angle > 90 ? 0.35 : 0.65;
          step = 0;
        }
        if (next === lastCut) readyAt = frame * FRAME_DT + 0.2;
        next++;
      }
    }
    // Straight routes, and routes that have ended, are live once the receiver has gone somewhere.
    if (readyAt < 0 && lastCut === 0 && (travelled > 9 || next >= path.length)) readyAt = frame * FRAME_DT;
    at.push(pos);
  }
  return { path, at, readyAt: readyAt < 0 ? seconds : readyAt };
}

/** Moves the coverage defenders one frame. */
function coverStep(
  call: DefenseCall, play: Play, now: Record<DefenseId, Vec>, runners: Partial<Record<SkillId, Runner>>, frame: number, yardsToGoal: number,
) {
  const { jobs } = call;
  const { spots } = play.formation;
  const t = frame * FRAME_DT;
  const spotOf = (id: SkillId, lag = 0): Vec => runners[id]?.at[Math.max(0, frame - Math.round(lag / FRAME_DT))] ?? spots[id];
  const prev = Object.fromEntries(DEFENSE_IDS.map((d) => [d, now[d]])) as Record<DefenseId, Vec>;

  for (const id of DEFENSE_IDS) {
    const job = jobs[id];
    if (job.type === 'rush') continue;
    const me = prev[id];
    const linebacker = isLinebacker(call, id);
    let speed = defenderSpeed(call, id) * Math.min(1, 0.45 + t * 1.3);
    let goal: Vec;

    // Linebackers step up on a run fake, unless they are already looking for the deep ball.
    if (play.playAction && t < (underCenter(play.formation) ? 0.65 : 0.55) && call.focus !== 'deep' && (linebacker || (id === 'SS' && job.type === 'zone' && !job.deep))) {
      now[id] = moveToward(me, { x: me.x, y: 2 }, 4 * FRAME_DT);
      continue;
    }

    // A back who looks like a blocker gets lost for a moment.
    if (play.kind === 'screen' && !call.focus && job.type === 'man' && job.on === screenTarget(play) && t < 1) continue;

    if (call.focus === 'screen' && id === 'WLB') {
      goal = spotOf(screenTarget(play), 0.1);
    } else if (job.type === 'man') {
      const tight = call.focus === 'quick' && play.kind === 'quick';
      const lag = (linebacker ? 0.28 : call.coverage === 'manBlitz' ? 0.3 : 0.18) - (tight ? 0.12 : 0);
      const mark = spotOf(job.on, lag);
      const inside = mark.x < FIELD_WIDTH / 2 ? 0.5 : -0.5;
      const over = call.focus === 'deep' ? 2 : 0.7;
      goal = { x: mark.x + inside, y: mark.y + over };
      // Hold the cushion until the receiver closes it.
      if (mark.y > spots[job.on].y + 0.3 && mark.y < me.y - 1.8) goal = { x: goal.x, y: me.y + 0.4 };
      // Traffic: crossing routes make man defenders go around bodies.
      const traffic = RECEIVERS.some((r) => r !== job.on && runners[r] && dist(spotOf(r), me) < 2.6)
        || DEFENSE_IDS.some((d) => d !== id && jobs[d].type === 'man' && dist(prev[d], me) < 2.2);
      if (traffic && t > 0.4) speed *= 0.55;
    } else {
      const sharp = call.focus === 'quick' || call.focus === 'deep'; // expecting the pass
      const home = { x: job.x, y: job.y };
      if (call.focus === 'deep') home.y += 3;
      home.y = Math.min(home.y, yardsToGoal + END_ZONE - 3);
      const threats = RECEIVERS.filter((r) => runners[r]).map((r) => spotOf(r, sharp ? 0 : 0.2))
        .filter((s) => s.x >= job.x0 - 0.5 && s.x <= job.x1 + 0.5);
      if (job.deep) {
        const deepest = threats.filter((s) => s.y > 7).sort((a, b) => b.y - a.y)[0];
        goal = deepest
          ? { x: lerp(home.x, deepest.x, call.focus === 'deep' ? 0.95 : 0.8), y: Math.max(home.y - 3, deepest.y + 2.2) }
          : home;
      } else {
        const near = threats.filter((s) => s.y > 0 && s.y < job.y + (sharp ? 14 : 10)).sort((a, b) => dist(a, home) - dist(b, home))[0];
        goal = near ? mix(home, near, sharp ? 0.95 : 0.65) : home;
        if (!sharp) speed *= 0.85;
      }
    }
    now[id] = clampToField(moveToward(me, goal, speed * FRAME_DT), yardsToGoal);
  }
}

const flightTime = (from: Vec, to: Vec) => 0.12 + dist(from, to) / 25;

function nearestDefender(spots: Record<DefenseId, Vec>, to: Vec, ignore: DefenseId[]): { id: DefenseId; gap: number } {
  let best: { id: DefenseId; gap: number } = { id: 'FS', gap: Infinity };
  for (const id of DEFENSE_IDS) {
    if (ignore.includes(id)) continue;
    const gap = dist(spots[id], to);
    if (gap < best.gap) best = { id, gap };
  }
  return best;
}

/** How far the nearest defender will be from the catch if the ball goes out at frame `f`. */
function gapAtCatch(call: DefenseCall, shadow: Record<DefenseId, Vec>[], f: number, catchFrame: number, spot: Vec, rushers: DefenseId[]): number {
  const start = Math.min(catchFrame, f + Math.round(REACTION / FRAME_DT));
  const closing = (catchFrame - start) * FRAME_DT * BREAK_SPEED;
  let best = Infinity;
  for (const id of DEFENSE_IDS) {
    if (rushers.includes(id)) continue;
    best = Math.min(best, dist(shadow[catchFrame][id], spot), dist(shadow[start][id], spot) - closing * defenderSpeed(call, id));
  }
  return Math.max(0, best);
}

export function completionChance(separation: number, airYards: number, hurried: boolean): number {
  const open = 1 / (1 + Math.exp(-1.25 * (separation - 1.6)));
  const far = Math.max(0, airYards - 12) * 0.025;
  return clamp(Math.min(0.96, 0.05 + 0.96 * open) - far - (hurried ? 0.18 : 0), 0.04, 0.96);
}

/** Chance that a ball which was not caught is picked off. Defenders jump throws they expect. */
export function interceptionChance(separation: number, hurried: boolean, expected = false): number {
  return clamp((separation < 1 ? 0.2 : separation < 2 ? 0.1 : 0.03) + (hurried ? 0.06 : 0) + (expected ? 0.12 : 0), 0, 0.35);
}

interface Throw {
  frame: number;
  target: SkillId;
  catchFrame: number;
  spot: Vec;
  separation: number;
  score: number;
}

export function resolvePass(play: Play, call: DefenseCall, yardsToGoal: number, rng: Rng): PlayResult {
  const horizon = LAST_THROW + 3;
  const lastFrame = Math.round(horizon / FRAME_DT);
  const runners: Partial<Record<SkillId, Runner>> = {};
  for (const id of RECEIVERS) if (play.routes[id]) runners[id] = runRoute(play.formation, id, play.routes[id]!, yardsToGoal, horizon);

  const quarterback = dropBack(play, yardsToGoal, horizon);
  const luck = rollSnap(call, rng);
  let rush = protect(play, call, quarterback, luck);
  const { rushers } = rush;
  const pressureTime = clamp(rush.pressureTime, 1.4, LAST_THROW);

  // 1. Let the coverage play out with no throw, to see who comes open and when.
  const live = { ...call.look };
  const shadow: Record<DefenseId, Vec>[] = [{ ...live }];
  for (let f = 1; f <= lastFrame; f++) {
    coverStep(call, play, live, runners, f, yardsToGoal);
    shadow.push({ ...live });
  }

  // 2. The QB goes through his reads in order, and throws to the first one who is open.
  const firstThrow = play.playAction ? 1.9 : play.kind === 'screen' ? 1.3 : 0.8;
  const deadline = Math.min(pressureTime, play.kind === 'quick' ? QUICK_THROW : LAST_THROW);
  const { order, alert } = progression(play, call);
  const at = (id: SkillId, f: number, vision: number): Throw => {
    const runner = runners[id]!;
    let catchFrame = f;
    for (let i = 0; i < 3; i++) catchFrame = Math.min(lastFrame, f + Math.round(flightTime(quarterback[f], runner.at[catchFrame]) / FRAME_DT));
    const spot = runner.at[catchFrame];
    const separation = gapAtCatch(call, shadow, f, catchFrame, spot, rushers);
    const score = vision + Math.min(separation, 4.5) + clamp(spot.y, -3, 22) * 0.12 - f * FRAME_DT * 0.3;
    return { frame: f, target: id, catchFrame, spot, separation, score };
  };
  const better = (a: Throw | null, b: Throw) => (!a || b.score > a.score ? b : a);
  let best: Throw | null = null;
  let fallback: Throw | null = null;
  let clock = firstThrow;
  const seen: { id: SkillId; vision: number }[] = [];
  for (const id of order) {
    if (clock > deadline) break;
    const { readyAt } = runners[id]!;
    // The QB does not see everyone equally well.
    const vision = bell(rng) * 0.35;
    seen.push({ id, vision });
    const until = Math.max(clock, readyAt) + LOOK_TIME;
    let look: Throw | null = null;
    for (let f = Math.round(clock / FRAME_DT); f * FRAME_DT <= Math.min(until, deadline); f++) {
      if (f * FRAME_DT >= readyAt) look = better(look, at(id, f, vision));
      else fallback = better(fallback, at(id, f, vision));
    }
    clock = until;
    if (look && look.separation + vision >= (id === alert ? ALERT_OPEN : OPEN)) {
      best = look;
      break;
    }
  }
  if (!best) {
    // Nobody was open on the way through. With time left, he comes back to whoever is.
    for (const { id, vision } of seen) {
      for (let f = Math.round(Math.max(firstThrow, Math.min(clock, deadline - 0.2)) / FRAME_DT); f * FRAME_DT <= deadline; f++) {
        if (f * FRAME_DT >= runners[id]!.readyAt) best = better(best, at(id, f, vision));
      }
    }
  }

  const protectors = rush.protection.plans.length;
  const facts: PlayFacts = {
    pressureTime, rushers: rushers.length, protectors, scheme: rush.protection.scheme, front: rush.protection.read.front, stunt: rush.stunt,
    tackler: rush.by ?? undefined, freed: rush.by ? (rush.beat ? 'beat' : 'unblocked') : undefined, beat: rush.beat ?? undefined,
  };

  // 3. Nobody open in time: a sack, or a throw under pressure.
  const covered = !best || best.separation < 0.9;
  const sackChance = !best ? 0.65 : covered ? 0.4 : best.frame * FRAME_DT > pressureTime - 0.2 ? 0.25 : rushers.length > protectors ? 0.08 : 0.02;
  const choice = best ?? fallback;
  if (!choice || rng() < sackChance) {
    return finishSack(play, call, yardsToGoal, runners, shadow, quarterback, rush, pressureTime, facts);
  }

  facts.read = order.indexOf(choice.target) + 1;
  facts.reads = order.length;
  facts.alert = choice.target === alert || undefined;
  const hurried = !best || choice.frame * FRAME_DT > pressureTime - 0.12;
  // A QB on the move stops to throw, so the rush chases him to there and no further.
  if (play.routes.QB) rush = protect(play, call, quarterback.map((at, f) => (f > choice.frame ? quarterback[choice.frame] : at)), luck, rush.protection);
  return finishThrow(play, call, yardsToGoal, runners, quarterback, rush, choice, hurried, facts, rng);
}

/** The QB's spot at each frame: a short drop, or the rollout that was drawn. */
function dropBack(play: Play, yardsToGoal: number, seconds: number): Vec[] {
  if (play.routes.QB) return runRoute(play.formation, 'QB', play.routes.QB, yardsToGoal, seconds).at;
  const from = play.formation.spots.QB;
  const under = underCenter(play.formation);
  // From under center the drop is longer, so the QB hurries it.
  const depth = play.kind === 'quick' ? (under ? -4.8 : -5.8) : play.kind === 'screen' ? -8 : -7.4;
  const path = [from, { x: from.x, y: Math.min(depth, from.y) }];
  return Array.from({ length: Math.round(seconds / FRAME_DT) + 1 }, (_, f) => pointAlong(path, f * FRAME_DT * (under ? 4.8 : 3.4)));
}

/** Tracks for every player, built frame by frame. */
class Film {
  tracks = {} as Record<PlayerId, Vec[]>;
  ball: Vec[] = [];
  now = {} as Spots;

  constructor(private formation: Formation, look: Record<DefenseId, Vec>, private yardsToGoal: number) {
    for (const id of OFFENSE_IDS) this.now[id] = { ...this.formation.spots[id] };
    for (const id of DEFENSE_IDS) this.now[id] = { ...look[id] };
    for (const id of [...OFFENSE_IDS, ...DEFENSE_IDS]) this.tracks[id] = [];
    this.record(this.now.QB);
  }

  record(ball: Vec) {
    for (const id of [...OFFENSE_IDS, ...DEFENSE_IDS]) this.tracks[id].push(clampToField(this.now[id], this.yardsToGoal));
    this.ball.push({ ...ball });
  }
}

/** Puts the line and the rush where the fight up front has them. */
function pocketStep(film: Film, rush: PassProtection, frame: number) {
  Object.assign(film.now, rush.frames[frame].blockers, rush.frames[frame].rushers);
}

function finishSack(
  play: Play, call: DefenseCall, yardsToGoal: number, runners: Partial<Record<SkillId, Runner>>, shadow: Record<DefenseId, Vec>[],
  quarterback: Vec[], rush: PassProtection, pressureTime: number, facts: PlayFacts,
): PlayResult {
  const film = new Film(play.formation, call.look, yardsToGoal);
  const frames = Math.round(pressureTime / FRAME_DT);
  const { rushers } = rush;
  const spot = quarterback[frames];
  const killer = rush.by ?? rushers.reduce((a, b) => (dist(rush.frames[frames].rushers[b]!, spot) < dist(rush.frames[frames].rushers[a]!, spot) ? b : a));
  for (let f = 1; f <= frames; f++) {
    const t = f * FRAME_DT;
    film.now.QB = quarterback[f];
    for (const [id, r] of Object.entries(runners) as [SkillId, Runner][]) film.now[id] = r.at[f];
    for (const id of DEFENSE_IDS) if (!rushers.includes(id)) film.now[id] = shadow[f][id];
    pocketStep(film, rush, f);
    if (t > pressureTime - 0.6) film.now[killer] = mix(film.now[killer], quarterback[f], clamp((t - pressureTime + 0.6) / 0.6, 0, 1) * 0.85);
    film.record(film.now.QB);
  }
  const yards = Math.min(-1, Math.round(quarterback[frames].y));
  const ballOn = 100 - yardsToGoal;
  const safety = ballOn + yards <= 0;
  return {
    formation: play.formation, outcome: 'sack', yards: safety ? -ballOn : yards, touchdown: false, safety, facts, tracks: film.tracks, ball: film.ball,
  };
}

function finishThrow(
  play: Play, call: DefenseCall, yardsToGoal: number, runners: Partial<Record<SkillId, Runner>>, quarterback: Vec[],
  rush: PassProtection, choice: Throw, hurried: boolean, facts: PlayFacts, rng: Rng,
): PlayResult {
  const film = new Film(play.formation, call.look, yardsToGoal);
  const release = quarterback[choice.frame];
  const { rushers } = rush;
  const cover = { ...call.look };

  for (let f = 1; f <= choice.catchFrame; f++) {
    film.now.QB = quarterback[Math.min(f, choice.frame)];
    for (const [id, r] of Object.entries(runners) as [SkillId, Runner][]) film.now[id] = r.at[f];
    const before = { ...cover };
    coverStep(call, play, cover, runners, f, yardsToGoal);
    if (f > choice.frame + Math.round(REACTION / FRAME_DT)) {
      // Ball in the air: defenders break on it if that gets them closer than their coverage does.
      for (const id of DEFENSE_IDS) {
        if (rushers.includes(id)) continue;
        // Man defenders have their backs to a throw behind the line.
        const job = call.jobs[id];
        if (choice.spot.y < 1 && job.type === 'man' && job.on !== choice.target) continue;
        // Zone defenders are dropping, so a screen takes them longer to see.
        if (choice.spot.y < 1 && f < choice.frame + 14 && call.focus !== 'screen') continue;
        const jump = moveToward(before[id], choice.spot, defenderSpeed(call, id) * BREAK_SPEED * FRAME_DT);
        if (dist(jump, choice.spot) < dist(cover[id], choice.spot)) cover[id] = jump;
      }
    }
    for (const id of DEFENSE_IDS) if (!rushers.includes(id)) film.now[id] = cover[id];
    pocketStep(film, rush, f);
    film.record(f <= choice.frame ? film.now.QB : mix(release, choice.spot, (f - choice.frame) / (choice.catchFrame - choice.frame)));
  }

  const { id: nearest, gap: separation } = nearestDefender(cover, choice.spot, rushers);
  const airYards = dist(release, choice.spot);
  const flight = { release: choice.frame, arrive: choice.catchFrame };
  Object.assign(facts, {
    target: choice.target, separation, nearest, hurried, throwDepth: choice.spot.y, throwTime: choice.frame * FRAME_DT,
  });

  if (rng() > completionChance(separation, airYards, hurried)) {
    if (rng() < interceptionChance(separation, hurried, call.focus === play.kind)) {
      return { ...finishInterception(play, film, choice.spot, nearest, yardsToGoal, facts, rng), flight };
    }
    const miss = { x: choice.spot.x + between(rng, -1.5, 1.5), y: choice.spot.y + 1.6 };
    for (let i = 1; i <= 5; i++) film.record(mix(choice.spot, miss, i / 5));
    return { formation: play.formation, outcome: 'incomplete', yards: 0, touchdown: false, safety: false, facts, flight, tracks: film.tracks, ball: film.ball };
  }

  const end = runAfterCatch(film, play, call, choice, yardsToGoal, facts, rng);
  const touchdown = end.y >= yardsToGoal;
  const ballOn = 100 - yardsToGoal;
  const raw = touchdown ? yardsToGoal : Math.min(Math.round(end.y), yardsToGoal - 1);
  const safety = ballOn + raw <= 0;
  const yards = safety ? -ballOn : raw;
  facts.yardsAfterCatch = Math.max(0, Math.round(yards - choice.spot.y));
  return { formation: play.formation, outcome: 'complete', yards, touchdown, safety, facts, flight, tracks: film.tracks, ball: film.ball };
}

/** The nearest defender takes the ball and runs it back a little way. */
function finishInterception(play: Play, film: Film, spot: Vec, thief: DefenseId, yardsToGoal: number, facts: PlayFacts, rng: Rng): PlayResult {
  const inEndZone = spot.y >= yardsToGoal;
  const length = inEndZone ? 0 : between(rng, 0, 14);
  // Returns stop short of the other goal line: there are no pick-sixes yet.
  const end = { x: clamp(spot.x + between(rng, -4, 4), 2, FIELD_WIDTH - 2), y: Math.max(spot.y - length, yardsToGoal - 99) };
  const from = film.now[thief];
  const steps = Math.max(6, Math.round(length / 7 / FRAME_DT));
  for (let i = 1; i <= steps; i++) {
    film.now[thief] = i <= 4 ? mix(from, spot, i / 4) : mix(spot, end, (i - 4) / (steps - 4));
    film.record(i <= 4 ? spot : film.now[thief]);
  }
  return {
    formation: play.formation, outcome: 'interception', yards: 0, returnSpot: end.y, touchdown: false, safety: false, facts, tracks: film.tracks, ball: film.ball,
  };
}

/** The receiver runs for open grass until someone brings them down. */
function runAfterCatch(
  film: Film, play: Play, call: DefenseCall, choice: Throw, yardsToGoal: number, facts: PlayFacts, rng: Rng,
): Vec {
  const me = choice.target;
  const screen = play.kind === 'screen';
  const top = speedOf(play.formation, me);
  const slowed = new Map<DefenseId, number>();
  const used = new Set<OffenseId>();
  // The rush has run past a screen and needs time to turn around.
  if (screen) for (const id of DEFENSE_IDS) if (call.jobs[id].type === 'rush') slowed.set(id, 32);
  let pos = choice.spot;
  let speed = top * 0.45;

  for (let i = 1; i <= 260; i++) {
    if (pos.y >= yardsToGoal) {
      // Carry on a step into the end zone, so the score reads clearly.
      if (i > 1) for (let k = 0; k < 4; k++) { pos = { x: pos.x, y: Math.min(pos.y + 0.35, yardsToGoal + 9) }; film.now[me] = pos; film.record(pos); }
      return pos;
    }
    speed = Math.min(top * 0.84, speed + 7 * FRAME_DT);
    const chaser = nearestDefender(film.now, pos, []);
    const threat = film.now[chaser.id];
    let dx = 0;
    if (chaser.gap < 7 && threat.y > pos.y - 1) dx = (pos.x >= threat.x ? 1 : -1) * 0.7;
    if (pos.x < 4) dx = Math.max(dx, 0.2);
    if (pos.x > FIELD_WIDTH - 4) dx = Math.min(dx, -0.2);
    const n = Math.hypot(dx, 1);
    const step = speed * FRAME_DT;
    pos = { x: clamp(pos.x + (dx / n) * step, 0.8, FIELD_WIDTH - 0.8), y: pos.y + step / n };
    film.now[me] = pos;

    for (const id of OFFENSE_IDS) {
      if (id === me || id === 'QB') continue;
      const lineman = !isSkill(id);
      if (lineman && !screen) continue;
      // Teammates look for someone to block between them and the ball.
      const mark = DEFENSE_IDS.filter((d) => dist(film.now[d], film.now[id]) < 7 && film.now[d].y > pos.y - 1)
        .sort((a, b) => dist(film.now[a], film.now[id]) - dist(film.now[b], film.now[id]))[0];
      if (mark) {
        film.now[id] = moveToward(film.now[id], mix(film.now[mark], pos, 0.25), (lineman ? 5 : 6) * FRAME_DT);
        if (!used.has(id) && dist(film.now[id], film.now[mark]) < 1.6) {
          used.add(id);
          if (rng() < (screen ? 0.8 : 0.5)) slowed.set(mark, i + Math.round((screen ? 1.8 : 0.7) / FRAME_DT));
        }
      } else {
        film.now[id] = moveToward(film.now[id], { x: film.now[id].x, y: pos.y + 4 }, (lineman ? 4.5 : 6) * FRAME_DT);
      }
    }

    for (const id of DEFENSE_IDS) {
      const held = (slowed.get(id) ?? 0) > i;
      const lead = clamp(dist(film.now[id], pos) / 9, 0, 2);
      const aim = { x: pos.x, y: pos.y + speed * lead };
      film.now[id] = moveToward(film.now[id], aim, defenderSpeed(call, id) * (held ? 0.12 : 1) * FRAME_DT);
      if (!held && dist(film.now[id], pos) < 1) {
        if (rng() < 0.9) {
          film.record(pos);
          return pos;
        }
        slowed.set(id, i + 16);
      }
    }
    film.record(pos);
    if (pos.x <= 0.85 || pos.x >= FIELD_WIDTH - 0.85) {
      facts.outOfBounds = true;
      return pos;
    }
  }
  return pos;
}
