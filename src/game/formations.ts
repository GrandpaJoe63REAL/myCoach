import { FIELD_WIDTH } from './constants';
import { clamp, dist } from './geometry';
import type { Formation, LineId, OffenseId, PackageId, Position, SkillId, Vec } from './types';

export const LINE_IDS: LineId[] = ['LT', 'LG', 'C', 'RG', 'RT'];
export const SKILL_IDS: SkillId[] = ['QB', 'RB', 'X', 'H', 'Z', 'TE'];
/** Everyone who can go out for a pass. */
export const RECEIVER_IDS: SkillId[] = ['X', 'H', 'Z', 'TE', 'RB'];
export const OFFENSE_IDS: OffenseId[] = [...LINE_IDS, ...SKILL_IDS];
export const isSkill = (id: string): id is SkillId => (SKILL_IDS as string[]).includes(id);

/** The ball is always snapped from here. */
export const BALL_X = 26.7;

export interface Package {
  id: PackageId;
  name: string;
  /** Which position each slot plays. The six slots stay the same in every package. */
  positions: Record<SkillId, Position>;
}

const BASE: Record<SkillId, Position> = { QB: 'QB', RB: 'RB', X: 'WR', H: 'WR', Z: 'WR', TE: 'TE' };
const pack = (id: PackageId, name: string, over: Partial<Record<SkillId, Position>> = {}): Package => ({ id, name, positions: { ...BASE, ...over } });

/** Named the way coaches do: running backs, then tight ends. The rest are receivers. */
export const PACKAGES: Record<PackageId, Package> = {
  '11': pack('11', '1 back, 1 tight end, 3 receivers'),
  '12': pack('12', '1 back, 2 tight ends, 2 receivers', { H: 'TE' }),
  '13': pack('13', '1 back, 3 tight ends, 1 receiver', { H: 'TE', Z: 'TE' }),
  '21': pack('21', '2 backs, 1 tight end, 2 receivers', { H: 'FB' }),
  '22': pack('22', '2 backs, 2 tight ends, 1 receiver', { H: 'FB', Z: 'TE' }),
  '23': pack('23', '2 backs, 3 tight ends, no receivers', { H: 'FB', Z: 'TE', X: 'TE' }),
  '20': pack('20', '2 backs, no tight ends, 3 receivers', { H: 'FB', TE: 'WR' }),
  '10': pack('10', '1 back, no tight ends, 4 receivers', { TE: 'WR' }),
  '00': pack('00', 'No backs, no tight ends, 5 receivers', { TE: 'WR', RB: 'WR' }),
};
/** The same thing in a few characters, for narrow menus. */
export function packageShort(id: PackageId): string {
  const [backs, ends] = [Number(id[0]), Number(id[1])];
  return `${backs} RB, ${ends} TE, ${5 - backs - ends} WR`;
}
/** Object keys that look like numbers get reordered, so the order is spelled out. */
export const PACKAGE_IDS: PackageId[] = ['11', '12', '13', '21', '22', '23', '20', '10', '00'];

const v = (x: number, y: number): Vec => ({ x, y });
const LINE: Record<LineId, Vec> = { LT: v(23.1, -0.9), LG: v(24.9, -0.8), C: v(BALL_X, -0.7), RG: v(28.5, -0.8), RT: v(30.3, -0.9) };
const GUN = v(BALL_X, -5);
const UNDER = v(BALL_X, -2);

const form = (id: string, name: string, pkg: PackageId, about: string, skill: Record<SkillId, Vec>): Formation =>
  ({ id, name, package: pkg, about, spots: { ...LINE, ...skill } });

export const FORMATIONS: Formation[] = [
  form('gun-doubles', 'Shotgun Doubles', '11', 'Balanced. It can run or throw to either side.',
    { QB: GUN, RB: v(24.2, -5.2), X: v(5, -0.8), H: v(14, -1.6), Z: v(48.3, -1.2), TE: v(32.3, -0.9) }),
  form('gun-trips', 'Shotgun Trips', '11', 'Three to the right. It floods one side of a zone.',
    { QB: GUN, RB: v(24.2, -5.2), X: v(5, -0.8), H: v(39.5, -1.6), Z: v(47.5, -1.6), TE: v(32.3, -0.9) }),
  form('gun-bunch', 'Shotgun Bunch', '11', 'Three packed together, so man defenders run into each other.',
    { QB: GUN, RB: v(24.2, -5.2), X: v(5, -0.8), H: v(36.4, -2.4), Z: v(40.6, -2.4), TE: v(38.5, -0.9) }),
  form('pistol', 'Pistol', '11', 'The back lines up behind the QB and can hit either side fast.',
    { QB: v(BALL_X, -4), RB: v(BALL_X, -7), X: v(5, -0.8), H: v(14, -1.6), Z: v(48.3, -1.2), TE: v(32.3, -0.9) }),
  form('singleback', 'Singleback', '11', 'Under center, which sells the run fake.',
    { QB: UNDER, RB: v(BALL_X, -7), X: v(6, -1.6), H: v(40.5, -1.6), Z: v(48.3, -0.8), TE: v(21.1, -0.9) }),
  form('ace', 'Twin Tight Ends', '12', 'A tight end on each side. Strong running either way.',
    { QB: UNDER, RB: v(BALL_X, -7), X: v(6.5, -1.6), H: v(21.1, -0.9), Z: v(47, -1.6), TE: v(32.3, -0.9) }),
  form('i-form', 'I-Formation', '21', 'A fullback leads the way for the back.',
    { QB: UNDER, RB: v(BALL_X, -7.4), X: v(6, -0.8), H: v(BALL_X, -4.7), Z: v(47.4, -1.6), TE: v(32.3, -0.9) }),
  form('split-backs', 'Split Backs', '21', 'A back on each side of the QB, to run or slip out for a pass.',
    { QB: UNDER, RB: v(23.7, -5.8), X: v(6, -0.8), H: v(29.7, -5.8), Z: v(47.4, -1.6), TE: v(32.3, -0.9) }),
  form('heavy-i', 'Heavy I', '22', 'Two tight ends and a fullback, with one receiver out wide.',
    { QB: UNDER, RB: v(BALL_X, -7.4), X: v(6, -1.6), H: v(BALL_X, -4.7), Z: v(21.1, -0.9), TE: v(32.3, -0.9) }),
  form('goal-line', 'Goal Line', '23', 'Everyone in tight. For when you need a yard.',
    { QB: UNDER, RB: v(BALL_X, -7.4), X: v(33.7, -2.1), H: v(BALL_X, -4.7), Z: v(21.1, -0.9), TE: v(32.3, -0.7) }),
  form('four-wide', 'Four Wide', '10', 'Two receivers on each side pull linebackers out of the middle.',
    { QB: GUN, RB: v(24.2, -5.2), X: v(5, -0.8), H: v(14, -1.6), Z: v(48.3, -0.8), TE: v(39.4, -1.6) }),
  form('empty', 'Empty', '00', 'Five receivers and nobody to help block.',
    { QB: GUN, RB: v(18, -1.6), X: v(5, -0.8), H: v(11.5, -1.6), Z: v(48.3, -0.8), TE: v(39.4, -1.6) }),
];
export const formation = (id: string): Formation => FORMATIONS.find((f) => f.id === id)!;
export const BASE_FORMATION = FORMATIONS[0];

export const positionOf = (f: Formation, id: SkillId): Position => PACKAGES[f.package].positions[id];

/** What is written on a player. It changes when a package puts someone else in the slot. */
export function labelOf(f: Formation, id: SkillId): string {
  const now = positionOf(f, id);
  if (now === BASE[id]) return id;
  if (now === 'FB') return 'FB';
  if (now === 'TE') return id === 'X' || (id === 'Z' && positionOf(f, 'H') === 'TE') ? 'TE3' : 'TE2';
  return id === 'TE' ? 'Y' : 'F';
}

/** Nobody lines up farther out on the same side. */
export function isWidest(f: Formation, id: SkillId): boolean {
  const side = Math.sign(f.spots[id].x - BALL_X);
  return RECEIVER_IDS.every((o) => o === id || (f.spots[o].x - f.spots[id].x) * side < 0);
}

export function playerName(f: Formation, id: SkillId): string {
  const position = positionOf(f, id);
  if (position === 'QB') return 'quarterback';
  if (position === 'RB') return 'running back';
  if (position === 'FB') return 'fullback';
  if (position === 'TE') return { TE: 'tight end', TE2: 'second tight end', TE3: 'third tight end' }[labelOf(f, id)] ?? 'tight end';
  return !isWidest(f, id) ? 'slot receiver' : f.spots[id].x < BALL_X ? 'left receiver' : 'right receiver';
}

const LINE_GAP = 3;
const TIGHT = 4;

/** Where the line starts and ends, ignoring linemen split off on their own. */
export function lineEdges(f: Formation): { left: number; right: number } {
  let left = BALL_X;
  let right = BALL_X;
  const xs = LINE_IDS.map((id) => f.spots[id].x).sort((a, b) => a - b);
  for (const x of xs) if (x > right && x - right <= LINE_GAP) right = x;
  for (const x of xs.reverse()) if (x < left && left - x <= LINE_GAP) left = x;
  return { left, right };
}

/** Close enough to the line to block for the QB: tight, or in the backfield. */
export function isInside(f: Formation, id: OffenseId): boolean {
  const { left, right } = lineEdges(f);
  return f.spots[id].x >= left - TIGHT && f.spots[id].x <= right + TIGHT;
}
export const isBack = (f: Formation, id: OffenseId) => isInside(f, id) && f.spots[id].y < -3;
export const underCenter = (f: Formation) => f.spots.QB.y > -3;

// Building your own.

const ON_LINE = -1;
const isOnLine = (at: Vec) => at.y >= ON_LINE;
const SPACING = 1.5;

/** Where a player ends up when you drag them. Returns the same formation if the spot is taken. */
export function movePlayer(f: Formation, id: OffenseId, to: Vec): Formation {
  if (id === 'C') return f; // the center is over the ball
  let at: Vec;
  if (id === 'QB') at = v(clamp(to.x, BALL_X - 3, BALL_X + 3), clamp(to.y, -9, UNDER.y));
  else if (!isSkill(id)) at = v(clamp(to.x, 2, FIELD_WIDTH - 2), LINE[id].y);
  else {
    // Pull players clearly on or off the line, so it is easy to tell which.
    const y = to.y > -1.2 ? -0.8 : Math.min(to.y, -1.6);
    at = v(clamp(to.x, 1.2, FIELD_WIDTH - 1.2), Math.max(y, -9));
  }
  const taken = OFFENSE_IDS.some((o) => o !== id && dist(f.spots[o], at) < (id === 'QB' && o === 'C' ? 1.2 : SPACING));
  return taken ? f : customized(f, { spots: { ...f.spots, [id]: at } });
}

export const changePackage = (f: Formation, id: PackageId): Formation => customized(f, { package: id });

/** The same formation facing the other way. */
export function flip(f: Formation): Formation {
  const twin: Partial<Record<OffenseId, OffenseId>> = { LT: 'RT', RT: 'LT', LG: 'RG', RG: 'LG' };
  const spots = Object.fromEntries(OFFENSE_IDS.map((id) => {
    const { x, y } = f.spots[twin[id] ?? id];
    return [id, v(2 * BALL_X - x, y)];
  })) as Formation['spots'];
  return customized(f, { spots });
}

const customized = (f: Formation, over: Partial<Formation>): Formation =>
  ({ ...f, id: 'custom', name: 'Your formation', about: 'Built by you.', ...over });

/** What a referee would say. The game still lets you run it. */
export function ruleProblem(f: Formation): string | null {
  const line = OFFENSE_IDS.filter((id) => isOnLine(f.spots[id])).sort((a, b) => f.spots[a].x - f.spots[b].x);
  if (line.length < 7) return `only ${line.length} players are on the line, and the rules ask for 7`;
  const covered = line.slice(1, -1).find(isSkill);
  if (covered) return `${labelOf(f, covered)} has a teammate outside on the line, so couldn't go out for a pass`;
  return null;
}
