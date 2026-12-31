import { DEFENSE_IDS } from '../defense';
import { BALL_X, isBack, isInside, isSkill, OFFENSE_IDS, positionOf, underCenter } from '../formations';
import { dist } from '../geometry';
import type { DefenseId, Formation, OffenseId, Play, Vec } from '../types';
import { roleFor, scanFront } from './scan';
import {
  FirstStep, Front, PlayDirection, PlayType, SchemeFamily, type BlockJob, type BlockPlan, type LineRead, type LineSlot, type Protection,
} from './types';

/*
 * Turns a play and a defensive look into one job per blocker. The rules are the ones linemen use:
 * find out who is covered, then apply the scheme. Nothing here is random, and nothing here knows
 * the coverage, so a disguise fools the line too.
 */

const STEP: Record<BlockJob, FirstStep> = {
  drive: FirstStep.DriveStep, lock: FirstStep.DriveStep, climb: FirstStep.DriveStep, stalk: FirstStep.DriveStep, lead: FirstStep.DriveStep,
  reach: FirstStep.ZoneReach, cutoff: FirstStep.ZoneReach, combo: FirstStep.ZoneReach,
  down: FirstStep.DownBlock, pull: FirstStep.SkipPull, kick: FirstStep.SkipPull,
  slide: FirstStep.PassSet, sort: FirstStep.PassSet, scan: FirstStep.PassSet, pin: FirstStep.PassSet, hinge: FirstStep.PassSet, release: FirstStep.PassSet,
};

const STALK_REACH = 12;
const EDGE_RUN = 5.5;
const OFF_TACKLE = 1.6;

export function schemeOf(play: Play, holeX: number): SchemeFamily {
  if (play.scheme) return play.scheme;
  if (play.carrier) {
    const wide = Math.abs(holeX - BALL_X);
    if (wide > EDGE_RUN) return SchemeFamily.OutsideZone;
    if (play.carrier === 'QB' && underCenter(play.formation)) return SchemeFamily.Duo;
    const lead = leadBacks(play).length > 0;
    if (wide > OFF_TACKLE) return lead ? SchemeFamily.Power : SchemeFamily.OutsideZone;
    return lead ? SchemeFamily.Base : SchemeFamily.InsideZone;
  }
  if (play.kind === 'screen') return SchemeFamily.ScreenPass;
  if (play.routes.QB) return SchemeFamily.RolloutPass;
  return play.kind === 'quick' ? SchemeFamily.SlidePass : SchemeFamily.DropbackPass;
}

/** Everyone who blocks: no route, and not the one with the ball. */
export const blockersFor = (play: Play): OffenseId[] =>
  OFFENSE_IDS.filter((id) => id !== 'QB' && id !== play.carrier && !(id in play.routes));
const leadBacks = (play: Play) => blockersFor(play).filter((id) => isBack(play.formation, id));

/** Keeps track of who still needs a job, and who still needs blocking. */
class Huddle {
  plans = new Map<OffenseId, BlockPlan>();
  constructor(readonly f: Formation, readonly look: Record<DefenseId, Vec>, readonly read: LineRead, readonly hole: Vec, readonly blockers: OffenseId[]) {}

  give(id: OffenseId, job: BlockJob, target: DefenseId | null, more: Partial<BlockPlan> = {}) {
    if (this.plans.has(id)) return;
    const slot = this.read.slots.find((s) => s.id === id);
    this.plans.set(id, {
      id, role: roleFor(this.f, id, this.read.side), covered: !!slot?.covered, step: STEP[job], job, target,
      partner: null, climbTo: null, path: [], push: { x: 0, y: 1 }, ...more,
    });
  }
  /** Two blockers on one defender. The second leaves for a linebacker. */
  combo(lead: OffenseId, helper: OffenseId, target: DefenseId, climbTo: DefenseId | null, push: Vec, job: BlockJob = 'drive') {
    this.give(lead, job, target, { partner: helper, push });
    this.give(helper, 'combo', target, { partner: lead, climbTo, push });
  }
  free = (id: OffenseId) => !this.plans.has(id);
  get open(): LineSlot[] { return this.read.slots.filter((s) => this.free(s.id)); }
  get backs(): OffenseId[] { return this.blockers.filter((id) => isBack(this.f, id) && this.free(id)); }
  taken(d: DefenseId) { return [...this.plans.values()].some((p) => p.target === d || p.climbTo === d); }
  get openDown(): DefenseId[] { return this.read.down.filter((d) => !this.taken(d)); }
  /** Linebackers nobody has, starting with the closest to a spot. */
  backer(nearX: number): DefenseId | null {
    return this.read.backers.filter((d) => !this.taken(d)).sort((a, b) => Math.abs(this.look[a].x - nearX) - Math.abs(this.look[b].x - nearX))[0] ?? null;
  }
  x = (id: OffenseId) => this.f.spots[id].x;
  /** Positive on the side the play is going to. */
  playside = (x: number) => (x - BALL_X) * this.read.side;
  nearest(slots: LineSlot[], x: number, within: number): LineSlot | undefined {
    return slots.filter((s) => Math.abs(s.x - x) <= within).sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
  }
}

/** Inside and outside zone. Covered linemen block who is on them, and uncovered linemen help, then climb. */
function zone(h: Huddle, outside: boolean) {
  const { side, slots } = h.read;
  const push: Vec = outside ? { x: side * 0.35, y: 0.75 } : { x: 0, y: 1 };
  const jobFor = (s: LineSlot): BlockJob => (h.playside(s.x) < -1 ? 'cutoff' : outside ? 'reach' : 'drive');

  // Someone past the end of the line still has to be blocked, by whoever is closest and uncovered.
  for (const d of h.read.down.filter((d) => !slots.some((s) => s.covered === d))) {
    const s = h.nearest(slots.filter((o) => !o.covered && h.free(o.id)), h.look[d].x, 3.4);
    if (s) h.give(s.id, h.playside(s.x) > 0 ? 'reach' : 'cutoff', d, { push });
  }
  // From the play side in, each uncovered lineman steps to the covered man on his play side.
  const order = [...slots].sort((a, b) => (b.x - a.x) * side);
  order.forEach((s, i) => {
    if (s.covered || !h.free(s.id)) return;
    const mate = [order[i - 1], order[i + 1]].find((o) => o?.covered && h.free(o.id) && Math.abs(o.x - s.x) < 2.6);
    if (mate) h.combo(mate.id, s.id, mate.covered!, h.backer(s.x + side * 1.5), push, jobFor(mate));
  });
  for (const s of order) {
    if (!h.free(s.id)) continue;
    if (s.covered) h.give(s.id, jobFor(s), s.covered, { push });
    else h.give(s.id, 'climb', h.backer(s.x + side * 1.5), { push });
  }
  // A fullback leads. With nobody to lead on, he cuts off the back side.
  for (const id of h.backs) lead(h, id, push);
}

interface GapRules {
  /** Backside linemen who pull, first to last. */
  pullers: ('G' | 'T')[];
  /** The first puller kicks out the edge. Otherwise he leads through for a linebacker. */
  firstKicks: boolean;
}

/** Power, Counter and Track: block down on the play side, and bring blockers around from the back side. */
function gap(h: Huddle, rules: GapRules) {
  const { side, slots, edge } = h.read;
  const [backT, backG]: OffenseId[] = side > 0 ? ['LT', 'LG'] : ['RT', 'RG'];
  const downPush: Vec = { x: -side * 0.75, y: 0.65 };
  const back = h.backs[0];
  const pull = (id: OffenseId, past: number, depth: number): Vec[] => [
    { x: (h.x(id) + BALL_X) / 2, y: -depth }, { x: h.hole.x - side * past, y: -depth }, { x: h.hole.x, y: 0.6 },
  ];

  // The edge gets kicked out by the first puller, a fullback, or failing both, the end man himself.
  const kicker = rules.firstKicks ? backG : back;
  if (kicker && edge.playside) {
    h.give(kicker, 'kick', edge.playside, {
      path: kicker === backG ? pull(backG, 1.5, 1.8).slice(0, 1) : [], push: { x: side * 0.85, y: 0.5 },
    });
  }
  if (!kicker && edge.playside) {
    // Block him out, away from the hole. Track runs outside him instead, so there he gets pinned inside.
    const end = h.nearest(h.open.filter((s) => h.playside(s.x) > 1), h.look[edge.playside].x, 3.4);
    const out = Math.abs(h.look[edge.playside].x - BALL_X) > Math.abs(h.hole.x - BALL_X);
    if (end) h.give(end.id, 'lock', edge.playside, { push: out ? { x: side * 0.7, y: 0.65 } : { x: -side * 0.6, y: 0.75 } });
  }
  for (const who of rules.pullers) {
    const id = who === 'G' ? backG : backT;
    h.give(id, 'pull', h.backer(h.hole.x), { path: pull(id, 0.8, who === 'G' ? 1.9 : 2.5), push: { x: 0, y: 1 } });
  }

  // The back side fills in for the pullers.
  const order = [...slots].sort((a, b) => (a.x - b.x) * side);
  for (const s of order.filter((o) => h.playside(o.x) < -0.5)) {
    if (!h.free(s.id)) continue;
    const mark = s.covered && !h.taken(s.covered) ? s.covered : h.openDown.filter((d) => h.playside(h.look[d].x) < 0.5)
      .sort((a, b) => Math.abs(h.look[a].x - s.x) - Math.abs(h.look[b].x - s.x))[0];
    if (mark && Math.abs(h.look[mark].x - s.x) < 3) h.give(s.id, 'cutoff', mark, { push: { x: 0, y: 1 } });
  }
  // Everyone from the center to the play side blocks the first man to his inside.
  for (const s of order.filter((o) => h.playside(o.x) >= -0.5)) {
    if (!h.free(s.id)) continue;
    const inside = h.openDown.filter((d) => (h.look[d].x - s.x) * side < 0.65 && (h.look[d].x - s.x) * side > -3)
      .sort((a, b) => Math.abs(h.look[a].x - s.x) - Math.abs(h.look[b].x - s.x))[0];
    if (inside) h.give(s.id, 'down', inside, { push: downPush });
  }
  // Whoever is left makes a double team at the point of attack, or takes a man nobody has.
  for (const s of [...h.open].sort((a, b) => (b.x - a.x) * side)) {
    const loose = h.openDown.filter((d) => Math.abs(h.look[d].x - s.x) < 2.6)[0];
    if (loose) {
      h.give(s.id, 'lock', loose, { push: { x: 0, y: 1 } });
      continue;
    }
    const mate = [...h.plans.values()].find((p) => p.job === 'down' && !p.partner && Math.abs(h.x(p.id) - s.x) < 2.6);
    if (mate) {
      mate.partner = s.id;
      h.give(s.id, 'combo', mate.target, { partner: mate.id, climbTo: h.backer(s.x), push: { x: -side * 0.25, y: 0.95 } });
    } else h.give(s.id, 'climb', h.backer(s.x), { push: { x: -side * 0.3, y: 0.9 } });
  }
  for (const id of h.backs) lead(h, id, { x: 0, y: 1 });
}

/** Duo: as many double teams as there are bodies for, driven straight back at the linebackers. */
function duo(h: Huddle) {
  const push: Vec = { x: 0, y: 1 };
  const fromBall = [...h.read.down].sort((a, b) => Math.abs(h.look[a].x - h.hole.x) - Math.abs(h.look[b].x - h.hole.x));
  let spare = h.open.length - fromBall.length;
  for (const d of fromBall) {
    const x = h.look[d].x;
    const first = h.nearest(h.open, x, 3);
    if (!first) continue;
    const second = spare > 0 ? h.nearest(h.open.filter((s) => s !== first), x, 2.2) : undefined;
    if (second) {
      h.combo(first.id, second.id, d, h.backer(second.x), push);
      spare--;
    } else h.give(first.id, 'drive', d, { push });
  }
  for (const s of h.open) h.give(s.id, 'climb', h.backer(s.x), { push });
  for (const id of h.backs) lead(h, id, push);
}

/** Man blocking: everyone locks onto one defender, matched so nobody has to cross a teammate. */
function base(h: Huddle) {
  const push: Vec = { x: 0, y: 1 };
  for (const d of h.read.down) {
    const s = h.read.slots.find((o) => o.covered === d && h.free(o.id)) ?? h.nearest(h.open, h.look[d].x, 3.4);
    if (s) h.give(s.id, 'lock', d, { push });
  }
  for (const id of h.backs) lead(h, id, push);
  for (const s of h.open) h.give(s.id, 'climb', h.backer(s.x), { push });
}

function lead(h: Huddle, id: OffenseId, push: Vec) {
  const target = h.backer(h.hole.x) ?? h.openDown[0] ?? null;
  h.give(id, 'lead', target, { path: [{ x: h.hole.x, y: -0.8 }], push });
}

/** Receivers block whoever is closest to them. */
function stalk(h: Huddle) {
  for (const id of h.blockers) {
    if (!h.free(id)) continue;
    const at = h.f.spots[id];
    const mark = DEFENSE_IDS.filter((d) => !h.taken(d) && dist(h.look[d], at) < STALK_REACH)
      .sort((a, b) => dist(h.look[a], at) - dist(h.look[b], at))[0] ?? null;
    h.give(id, 'stalk', mark, { push: { x: at.x < h.hole.x ? -0.5 : 0.5, y: 0.7 } });
  }
}

/** The side with more people who might rush. The line slides that way. */
export function slideSide(f: Formation, look: Record<DefenseId, Vec>, backX?: number): PlayDirection {
  let weight = 0;
  for (const d of DEFENSE_IDS) {
    if (look[d].y > 6.6 || Math.abs(look[d].x - BALL_X) > 10) continue;
    weight += Math.sign(look[d].x - BALL_X) * (look[d].y <= 3.5 ? 1 : 0.4);
  }
  if (Math.abs(weight) > 0.5) return weight > 0 ? PlayDirection.Right : PlayDirection.Left;
  // Even numbers: slide away from the back, who takes the edge on his side.
  return (backX ?? f.spots.QB.x + 1) < f.spots.QB.x ? PlayDirection.Right : PlayDirection.Left;
}

/** Full slide: everyone takes the gap on one side of him. The back has the edge that leaves open. */
function slide(h: Huddle) {
  const { side, slots, edge } = h.read;
  for (const s of [...slots].sort((a, b) => (b.x - a.x) * side)) {
    const mark = [...h.read.down, ...h.read.backers.filter((d) => h.look[d].y <= 3.5)]
      .filter((d) => !h.taken(d) && (h.look[d].x - s.x) * side > -0.5 && (h.look[d].x - s.x) * side < 2.6)
      .sort((a, b) => Math.abs(h.look[a].x - s.x) - Math.abs(h.look[b].x - s.x))[0] ?? null;
    h.give(s.id, 'slide', mark);
  }
  const left = edge.backside && !h.taken(edge.backside) ? edge.backside : null;
  // Anyone else left over goes to the closest lineman with an empty gap. With no back in, that includes the open edge.
  for (const d of h.openDown.filter((d) => d !== left || !h.backs.length)) {
    const idle = [...h.plans.values()].filter((p) => !p.target).sort((a, b) => Math.abs(h.x(a.id) - h.look[d].x) - Math.abs(h.x(b.id) - h.look[d].x))[0];
    if (idle) idle.target = d;
  }
  h.backs.forEach((id, i) => h.give(id, 'scan', i === 0 ? left ?? h.backer(h.x(id)) : h.backer(h.x(id))));
}

/** Five and six man protection: linemen on linemen, then sort out the linebackers from the inside. */
function dropback(h: Huddle) {
  // Odd fronts leave the guards free, and even fronts the center. Bear fronts leave nobody.
  const inside = [...h.read.down].sort((a, b) => Math.abs(h.look[a].x - BALL_X) - Math.abs(h.look[b].x - BALL_X));
  const order = h.read.front === Front.Even ? inside.reverse() : inside;
  for (const d of order) {
    const s = h.nearest(h.open, h.look[d].x, 3.4);
    if (s) h.give(s.id, 'sort', d);
  }
  for (const s of h.open) h.give(s.id, 'sort', h.backer(s.x));
  for (const id of h.backs) h.give(id, 'scan', h.openDown[0] ?? h.backer(h.x(id)));
}

/** Rollout: pin the edge inside on the side the QB goes to, and turn back to protect behind him. */
function rollout(h: Huddle) {
  const { side } = h.read;
  for (const s of [...h.read.slots].sort((a, b) => (b.x - a.x) * side)) {
    const play = h.playside(s.x) > 0.5;
    const mark = h.openDown.filter((d) => {
      const off = (h.look[d].x - s.x) * side;
      return play ? off > -1.2 && off < 3 : off > -3 && off < 1.2;
    }).sort((a, b) => Math.abs(h.look[a].x - s.x) - Math.abs(h.look[b].x - s.x))[0] ?? null;
    h.give(s.id, play ? 'pin' : 'hinge', mark);
  }
  for (const id of h.backs) h.give(id, 'scan', h.openDown[0] ?? h.backer(h.x(id)));
}

/** Screen: show pass, then three linemen let the rush go and get out in front. */
function screen(h: Huddle) {
  const goesLeft = h.read.side < 0;
  const mirror = (x: number) => (goesLeft ? x : 2 * BALL_X - x);
  const outside: [OffenseId, Vec][] = [
    [goesLeft ? 'LT' : 'RT', { x: mirror(9), y: 2.5 }], [goesLeft ? 'LG' : 'RG', { x: mirror(13), y: 3.5 }], ['C', { x: mirror(17), y: 3 }],
  ];
  for (const [id, at] of outside) h.give(id, 'release', null, { path: [at] });
  dropback(h);
}

export function planBlocks(play: Play, look: Record<DefenseId, Vec>, hole: Vec, aimX = hole.x): Protection {
  const f = play.formation;
  const scheme = schemeOf(play, hole.x);
  const blockers = blockersFor(play);
  const back = blockers.find((id) => isBack(f, id));
  const direction = scheme === SchemeFamily.SlidePass || scheme === SchemeFamily.DropbackPass
    ? slideSide(f, look, back && f.spots[back].x)
    : aimX >= BALL_X ? PlayDirection.Right : PlayDirection.Left;
  const h = new Huddle(f, look, scanFront(f, look, direction, blockers), hole, blockers);

  switch (scheme) {
    case SchemeFamily.InsideZone: zone(h, false); break;
    case SchemeFamily.OutsideZone: zone(h, true); break;
    case SchemeFamily.Power: gap(h, { pullers: ['G'], firstKicks: false }); break;
    case SchemeFamily.Counter: gap(h, { pullers: ['T'], firstKicks: true }); break;
    case SchemeFamily.Track: gap(h, { pullers: ['T'], firstKicks: false }); break;
    case SchemeFamily.Duo: duo(h); break;
    case SchemeFamily.Base: base(h); break;
    case SchemeFamily.SlidePass: slide(h); break;
    case SchemeFamily.DropbackPass: dropback(h); break;
    case SchemeFamily.RolloutPass: rollout(h); break;
    case SchemeFamily.ScreenPass: screen(h); break;
  }
  if (play.carrier) stalk(h);
  return { type: play.carrier ? PlayType.Run : PlayType.Pass, scheme, read: h.read, plans: [...h.plans.values()] };
}

/** How well someone blocks, with a lineman at 1. */
export function blockRating(f: Formation, id: OffenseId): number {
  if (!isSkill(id)) return 1;
  return { QB: 0.4, RB: 0.72, FB: 0.92, TE: 0.9, WR: isInside(f, id) ? 0.66 : 0.6 }[positionOf(f, id)];
}
