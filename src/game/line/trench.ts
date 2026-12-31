import { FRAME_DT } from '../constants';
import { isLinebacker } from '../alignment';
import { DEFENSE_IDS } from '../defense';
import { dist } from '../geometry';
import { OFFENSE_IDS } from '../formations';
import { bell, type Rng } from '../rng';
import type { DefenseCall, DefenseId, Formation, OffenseId, Vec } from '../types';
import { blockRating } from './schemes';
import { BlockState, FirstStep, type BlockJob, type BlockPlan, type Protection } from './types';

/*
 * The fight at the line, one frame at a time. All the luck is rolled once at the snap, in `rollSnap`.
 * After that nothing is random: the same snap always plays out the same way.
 */

export interface SnapLuck {
  /** How well each blocker plays this snap, around 1. */
  block: Record<OffenseId, number>;
  /** How well each defender fights off blocks this snap, around 1. */
  shed: Record<DefenseId, number>;
  /** Seconds each defender is early or late to read the play. */
  read: Record<DefenseId, number>;
  /** 0 to 1. A low number misses the tackle. */
  tackle: Record<DefenseId, number>;
  /** How sharp the ball carrier is this snap, around 1. */
  runner: number;
  /** Two rushers who swap lanes: the first crashes in, and the second loops behind him. */
  stunt: [DefenseId, DefenseId] | null;
}

const FORM = 0.25;
const STUNT_RATE = 0.22;

export function rollSnap(call: DefenseCall, rng: Rng): SnapLuck {
  const each = <T extends string>(ids: T[], roll: () => number) => Object.fromEntries(ids.map((id) => [id, roll()])) as Record<T, number>;
  const form = () => Math.max(0.5, 1 + bell(rng) * FORM);
  const block = each(OFFENSE_IDS, form);
  const shed = each(DEFENSE_IDS, form);
  const read = each(DEFENSE_IDS, () => bell(rng) * 0.07);
  const tackle = each(DEFENSE_IDS, rng);
  const runner = 1 + bell(rng) * 0.05;
  const games = rng() < STUNT_RATE;
  const left = rng() < 0.5;
  const inFirst = rng() < 0.5;
  const pair: [DefenseId, DefenseId] = left ? ['DT1', 'DE1'] : ['DT2', 'DE2'];
  const twist = games && pair.every((d) => call.jobs[d].type === 'rush');
  return { block, shed, read, tackle, runner, stunt: !twist ? null : inFirst ? pair : [pair[1], pair[0]] };
}

const CONTACT = 1.3;
/** How close a stray defender has to come before a free blocker takes him. */
const PICK_UP = 1.7;
const BODY = 0.85;
/** Yards per second of movement for each unit of extra force. */
const DRIVE = 1.7;
/** Run blockers fire out, which gives them a little more force than the man they hit. */
const FIRE_OUT = 1.38;
/** Share of a winning push a pass blocker uses. */
const HOLD = 0.25;
const FIRST_STEP_SECONDS = 0.22;
/** On a screen, linemen bump their man for this long before they let him go. */
export const CHIP_SECONDS = 0.45;
/** Seconds an average blocker needs to come off one man and find the other. A bad snap takes longer. */
const SWITCH_SECONDS = 0.45;
const TRADE_AGAIN = 1.5;
const BEATEN_SECONDS = 1.1;
/** A double team has to hold its man this long before anyone leaves. */
const CONTROL_SECONDS = 0.25;
const BLOCK_SPEED = 5.6;
const PULL_SPEED = 6.4;
const SET_SPEED = 4.4;
const ACCEL = 14;

/** Jobs that send a blocker across the line, so he can't trade men with a neighbor. */
const ROAMS = new Set<BlockJob>(['pull', 'kick', 'lead', 'release', 'stalk', 'climb']);

export interface Mover { at: Vec; v: Vec }

/** One blocker's live state. */
export interface Agent extends Mover {
  plan: BlockPlan;
  state: BlockState;
  /** Seconds in the current state. */
  clock: number;
  target: DefenseId | null;
  engaged: boolean;
  path: Vec[];
  /** Defenders who already beat him, and when he can try them again. */
  beatenBy: Map<DefenseId, number>;
  /** When he last traded men with a neighbor. */
  tradedAt: number;
  rating: number;
  speed: number;
}

/** One defender's live state. */
export interface Foe extends Mover {
  id: DefenseId;
  /** Where he wants to go this frame, and how fast. */
  goal: Vec;
  speed: number;
  rating: number;
  blockers: OffenseId[];
  /** 0 to 1. At 1 he is off the block. */
  shed: number;
  heldFor: number;
  shedFrom: OffenseId | null;
  startX: number;
}

export interface TrenchEvent { t: number; state: BlockState; id: OffenseId; on: DefenseId | null }

const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y });
const len = (a: Vec) => Math.hypot(a.x, a.y);
const unit = (a: Vec): Vec => { const l = len(a); return l < 1e-6 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l }; };
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y;

/** Turns a mover toward a goal, limited by how fast people can change direction. */
export function steer(m: Mover, goal: Vec, speed: number, accel = ACCEL) {
  const to = sub(goal, m.at);
  const d = len(to);
  // Slow down in time to stop on the spot.
  const want = d < 0.02 ? { x: 0, y: 0 } : { x: (to.x / d) * Math.min(speed, d / FRAME_DT), y: (to.y / d) * Math.min(speed, d / FRAME_DT) };
  const change = sub(want, m.v);
  const c = len(change);
  const limit = accel * FRAME_DT;
  const k = c > limit ? limit / c : 1;
  m.v = { x: m.v.x + change.x * k, y: m.v.y + change.y * k };
  m.at = { x: m.at.x + m.v.x * FRAME_DT, y: m.at.y + m.v.y * FRAME_DT };
}

export class Trench {
  agents = new Map<OffenseId, Agent>();
  foes = new Map<DefenseId, Foe>();
  events: TrenchEvent[] = [];
  t = 0;

  constructor(
    f: Formation, call: DefenseCall, readonly protection: Protection, readonly luck: SnapLuck,
    private pass: boolean, foes: DefenseId[], private shedRate: number,
  ) {
    for (const plan of protection.plans) {
      this.agents.set(plan.id, {
        plan, state: BlockState.FirstStep, clock: 0, target: plan.target, engaged: false, path: [...plan.path], beatenBy: new Map(), tradedAt: -Infinity,
        rating: blockRating(f, plan.id) * luck.block[plan.id] * (pass ? 1 : FIRE_OUT), speed: pass ? SET_SPEED : plan.path.length ? PULL_SPEED : BLOCK_SPEED,
        at: { ...f.spots[plan.id] }, v: { x: 0, y: 0 },
      });
    }
    for (const id of foes) {
      const rating = id.startsWith('D') ? 1 : isLinebacker(call, id) ? 0.88 : 0.68;
      this.foes.set(id, {
        id, at: { ...call.look[id] }, v: { x: 0, y: 0 }, goal: { ...call.look[id] }, speed: 0, rating: rating * luck.shed[id],
        blockers: [], shed: 0, heldFor: 0, shedFrom: null, startX: call.look[id].x,
      });
    }
  }

  /** Runs one frame. `guard` is who the line protects: the ball carrier, or the QB. */
  step(guard: Mover) {
    this.t += FRAME_DT;
    this.passOffStunts();
    for (const a of this.agents.values()) this.think(a, guard);
    this.contacts();
    for (const foe of this.foes.values()) this.moveFoe(foe, guard);
    for (const a of this.agents.values()) this.moveAgent(a, guard);
    this.separate();
  }

  private enter(a: Agent, state: BlockState, on: DefenseId | null) {
    if (a.state === state && a.target === on) return;
    a.state = state;
    a.clock = 0;
    a.target = on;
    a.engaged = false;
    this.events.push({ t: this.t, state, id: a.plan.id, on });
  }

  /** Picks the state for this frame. */
  private think(a: Agent, guard: Mover) {
    a.clock += FRAME_DT;
    const foe = a.target ? this.foes.get(a.target) : undefined;

    switch (a.state) {
      case BlockState.FirstStep: {
        // Pulls and leads run their path before they look for work. Everyone else takes one step.
        const arrived = a.path.length === 0 || (a.path.length === 1 && a.plan.job !== 'release' && !!foe && dist(foe.at, a.at) < 2);
        const touching = !!foe && dist(foe.at, a.at) < CONTACT && a.plan.job !== 'release';
        if (touching || (a.clock >= FIRST_STEP_SECONDS && arrived)) this.enter(a, BlockState.Engage, a.target);
        return;
      }
      case BlockState.StuntSwitch:
        if (a.clock * a.rating >= SWITCH_SECONDS) this.enter(a, BlockState.Engage, a.target);
        return;
      case BlockState.ClimbTrigger:
        if (!foe || this.lost(a, foe, guard)) this.enter(a, BlockState.Engage, this.findWork(a, guard));
        else if (dist(foe.at, a.at) < CONTACT) this.enter(a, BlockState.Engage, a.target);
        else {
          const stray = this.crossing(a);
          if (stray) this.enter(a, BlockState.Engage, stray);
        }
        return;
      case BlockState.Engage:
        if (foe && this.readyToClimb(a, foe)) {
          this.enter(a, BlockState.ClimbTrigger, a.plan.climbTo);
          return;
        }
        if (!a.engaged) {
          // Hit whoever shows up on the way, unless a teammate already has him.
          const stray = this.crossing(a);
          if (stray) {
            if (!this.bumped(a, stray)) this.enter(a, BlockState.Engage, stray);
            return;
          }
        }
        if (!foe || this.lost(a, foe, guard)) {
          const next = this.findWork(a, guard);
          if (next !== a.target) this.enter(a, BlockState.Engage, next);
        }
    }
  }

  /** The double team has its man, and a linebacker is close enough to matter. */
  private readyToClimb(a: Agent, foe: Foe): boolean {
    const { climbTo, partner } = a.plan;
    if (!climbTo || a.target !== a.plan.target || climbTo === a.target) return false;
    const backer = this.foes.get(climbTo);
    if (!backer) return false;
    const mate = partner && this.agents.get(partner);
    if (!mate || mate.target !== a.target) return false;
    const controlled = foe.blockers.length >= 2 && foe.heldFor >= CONTROL_SECONDS && foe.shed < 0.55;
    const inGap = backer.at.y < 4 || dist(backer.at, a.at) < 4.4;
    return controlled && (inGap || this.t > 1);
  }

  /** The man got away: he beat the block, or he is past the play. */
  private lost(a: Agent, foe: Foe, guard: Mover): boolean {
    if ((a.beatenBy.get(foe.id) ?? -1) > this.t) return true;
    if (this.pass) return false;
    return !a.engaged && this.t > 0.8 && foe.at.y < guard.at.y - 2;
  }

  /** The closest dangerous defender nobody is blocking. */
  private findWork(a: Agent, guard: Mover): DefenseId | null {
    const claimed = new Set([...this.agents.values()].filter((o) => o !== a && o.target).map((o) => o.target));
    let best: DefenseId | null = null;
    let bestCost = this.pass ? 6.5 : 8;
    for (const foe of this.foes.values()) {
      if ((a.beatenBy.get(foe.id) ?? -1) > this.t) continue;
      if (!this.pass && foe.at.y < guard.at.y - 1) continue;
      const cost = dist(foe.at, a.at) + dist(foe.at, guard.at) * 0.25 + (claimed.has(foe.id) ? 3 : 0);
      if (cost < bestCost) { best = foe.id; bestCost = cost; }
    }
    return best;
  }

  /** A free defender running right past, when the man he is after is further away. */
  private crossing(a: Agent): DefenseId | null {
    const man = a.target && this.foes.get(a.target);
    const own = man ? dist(man.at, a.at) : Infinity;
    for (const foe of this.foes.values()) {
      if (foe.id === a.target || (foe.blockers.length && !(this.pass && own > 3)) || (a.beatenBy.get(foe.id) ?? -1) > this.t) continue;
      const d = dist(foe.at, a.at);
      if (d < PICK_UP && d < own - 0.8) return foe.id;
    }
    return null;
  }

  /** When two rushers cross, neighbors trade men instead of chasing them. */
  private passOffStunts() {
    const line = [...this.agents.values()].filter((a) => a.target && this.foes.has(a.target) && a.state !== BlockState.StuntSwitch && !ROAMS.has(a.plan.job) && !a.path.length)
      .sort((a, b) => a.at.x - b.at.x);
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      if (this.t - Math.max(a.tradedAt, b.tradedAt) < TRADE_AGAIN || a.target === b.target || b.at.x - a.at.x > 4) continue;
      const [fa, fb] = [this.foes.get(a.target!)!, this.foes.get(b.target!)!];
      // Only a real cross counts: they started in order, and now they are not.
      if (fa.startX > fb.startX || fa.at.x - fb.at.x < 0.4 || Math.abs(fa.at.y - fb.at.y) > 4) continue;
      this.trade(a, b);
    }
  }

  private trade(a: Agent, b: Agent) {
    const [ta, tb] = [a.target, b.target];
    a.tradedAt = b.tradedAt = this.t;
    this.enter(a, BlockState.StuntSwitch, tb);
    this.enter(b, BlockState.StuntSwitch, ta);
    if (tb) a.beatenBy.delete(tb);
    if (ta) b.beatenBy.delete(ta);
  }

  /** In pass protection, a neighbor's man who crashes into you is yours, and your man is his. */
  private bumped(a: Agent, stray: DefenseId): boolean {
    if (!this.pass || !a.target || ROAMS.has(a.plan.job) || this.t - a.tradedAt < TRADE_AGAIN) return false;
    const mate = [...this.agents.values()].find((o) => o !== a && o.target === stray && !ROAMS.has(o.plan.job) && dist(o.at, a.at) < 4);
    if (!mate) return false;
    this.trade(a, mate);
    return true;
  }

  private contacts() {
    for (const foe of this.foes.values()) foe.blockers = [];
    for (const a of this.agents.values()) {
      const foe = a.target ? this.foes.get(a.target) : undefined;
      const able = a.state === BlockState.Engage && !!foe && (a.beatenBy.get(foe.id) ?? -1) <= this.t;
      a.engaged = able && dist(foe!.at, a.at) < (a.engaged ? CONTACT + 0.25 : CONTACT);
      if (a.engaged) foe!.blockers.push(a.plan.id);
    }
  }

  private pushOf(a: Agent, foe: Foe, guard: Mover): Vec {
    return this.pass ? unit(sub(foe.at, guard.at)) : unit(a.plan.push);
  }

  /** A blocked defender moves with the sum of everyone's force, his own included. */
  private moveFoe(foe: Foe, guard: Mover) {
    if (!foe.blockers.length) {
      foe.heldFor = 0;
      foe.shed = Math.max(0, foe.shed - FRAME_DT);
      steer(foe, foe.goal, foe.speed);
      return;
    }
    foe.heldFor += FRAME_DT;
    const want = unit(sub(foe.goal, foe.at));
    const force: Vec = { x: want.x * foe.rating, y: want.y * foe.rating };
    let power = 0;
    let leverage = -1;
    const toGuard = unit(sub(guard.at, foe.at));
    for (const id of foe.blockers) {
      const a = this.agents.get(id)!;
      const push = this.pushOf(a, foe, guard);
      force.x += push.x * a.rating;
      force.y += push.y * a.rating;
      power += a.rating;
      leverage = Math.max(leverage, dot(toGuard, unit(sub(a.at, foe.at))));
    }
    // Pass blockers hold their ground. They don't chase a beaten rusher downfield.
    if (this.pass && dot(force, toGuard) < 0) {
      force.x *= HOLD;
      force.y *= HOLD;
    }
    const drive = { x: foe.at.x + force.x * DRIVE, y: foe.at.y + force.y * DRIVE };
    steer(foe, drive, len(force) * DRIVE, 22);

    // Getting off the block is faster against weak blockers, with the ball near, and from the side.
    const near = this.pass ? 1 : dist(guard.at, foe.at) < 2.5 ? 1.7 : 1;
    const side = leverage < 0 ? 1.9 : leverage < 0.5 ? 1.25 : 1;
    foe.shed += this.shedRate * (foe.rating / power) ** 2.2 * near * side * FRAME_DT;
    if (foe.shed < 1) return;
    foe.shed = 0;
    foe.shedFrom = foe.blockers[0];
    for (const id of foe.blockers) this.agents.get(id)!.beatenBy.set(foe.id, this.t + BEATEN_SECONDS);
    foe.blockers = [];
  }

  private moveAgent(a: Agent, guard: Mover) {
    const foe = a.target ? this.foes.get(a.target) : undefined;
    if (a.path.length) {
      if (a.plan.job === 'release' && a.clock < CHIP_SECONDS) { steer(a, { x: a.at.x, y: -2.4 }, 2.5); return; }
      if (dist(a.at, a.path[0]) < 0.6 && !(a.plan.job === 'release' && a.path.length === 1)) a.path.shift();
      if (a.path.length) { steer(a, a.path[0], a.plan.job === 'release' ? 6.5 : a.speed); return; }
    }
    if (a.engaged && foe) {
      // Stay fitted up on him, between him and the ball, sharing the space with a teammate.
      const i = foe.blockers.indexOf(a.plan.id);
      const spread = foe.blockers.length > 1 ? (i - (foe.blockers.length - 1) / 2) * 0.9 : 0;
      const toGuard = unit(sub(guard.at, foe.at));
      const push = this.pushOf(a, foe, guard);
      const face = this.pass ? toGuard : unit({ x: -push.x + toGuard.x * 0.7, y: -push.y + toGuard.y * 0.7 });
      const fit = { x: foe.at.x + face.x * BODY - face.y * spread, y: foe.at.y + face.y * BODY + face.x * spread };
      steer(a, fit, 5, 30);
      return;
    }
    if (a.state === BlockState.FirstStep) { steer(a, this.firstStep(a, foe), a.speed * 0.8); return; }
    if (!foe) {
      steer(a, this.pass ? { x: a.at.x + (guard.at.x - a.at.x) * 0.1, y: Math.max(-2.4, guard.at.y + 2) } : { x: a.at.x, y: a.at.y + 3 }, 3);
      return;
    }
    // Meet him where he is going, a little to the side the ball is on.
    const lead = Math.min(0.5, dist(foe.at, a.at) / 9);
    const meet = { x: foe.at.x + foe.v.x * lead, y: foe.at.y + foe.v.y * lead };
    const toGuard = unit(sub(guard.at, meet));
    const spot = { x: meet.x + toGuard.x * BODY * 0.9, y: meet.y + toGuard.y * BODY * 0.9 };
    // Pass blockers wait for the rush instead of chasing it.
    if (this.pass) spot.y = Math.min(spot.y, -1.3);
    steer(a, spot, a.speed);
  }

  private firstStep(a: Agent, foe: Foe | undefined): Vec {
    const { x, y } = a.at;
    const { side } = this.protection.read;
    // When his man is right there, the first step is at him.
    if (!this.pass && foe && dist(foe.at, a.at) < 2.6) return { x: foe.at.x + foe.v.x * 0.2, y: foe.at.y + foe.v.y * 0.2 - 0.3 };
    switch (a.plan.step) {
      case FirstStep.PassSet: return { x: x + (a.plan.job === 'slide' ? side * 0.5 : 0) + (foe ? Math.sign(foe.at.x - x) * 0.3 : 0), y: Math.min(y, -1) - 0.8 };
      case FirstStep.ZoneReach: return { x: x + side * 1, y: y + 0.5 };
      case FirstStep.DownBlock: return { x: x - side * 0.8, y: y + 0.6 };
      default: return { x, y: y + 1 };
    }
  }

  /** Two bodies can't share a spot. Blocked pairs are already spaced by `moveAgent`. */
  private separate() {
    const all: Mover[] = [...this.agents.values(), ...this.foes.values()];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const [a, b] = [all[i], all[j]];
      const dx = b.at.x - a.at.x;
      const dy = b.at.y - a.at.y;
      const d = Math.hypot(dx, dy);
      if (d >= 0.75) continue;
      const push = (0.75 - d) * 0.35;
      const n = d < 1e-3 ? { x: 1, y: 0 } : { x: dx / d, y: dy / d };
      a.at = { x: a.at.x - n.x * push, y: a.at.y - n.y * push };
      b.at = { x: b.at.x + n.x * push, y: b.at.y + n.y * push };
    }
  }
}
