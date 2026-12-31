import { FIELD_WIDTH } from './constants';
import { clamp } from './geometry';
import { BALL_X, isBack, isWidest, positionOf } from './formations';
import type { Formation, SkillId, Vec } from './types';

/** Which set of preset routes a player picks from. It depends on where they stand, not only who they are. */
export type TreeId = 'outside' | 'inside' | 'tight' | 'back';
export type Side = 'left' | 'right';

export interface PresetRoute {
  name: string;
  about: string;
  /**
   * Yards toward the middle of the field (negative is toward the sideline), and yards past the line.
   * For backs, the first number is yards toward the side they are sent to.
   */
  points: [number, number][];
}

/** A preset on a player. Only backs are sent to a side: everyone else already stands on one. */
export interface PresetPick {
  tree: TreeId;
  name: string;
  side?: Side;
}

const r = (name: string, about: string, ...points: [number, number][]): PresetRoute => ({ name, about, points });

/**
 * The routes on Alex's four route trees, with break depths measured from the drawings.
 * Breaking routes carry on past the arrowhead, the way a receiver would keep running.
 * On option routes the receiver runs the solid line and does not read the defense.
 */
export const ROUTE_TREES: Record<TreeId, PresetRoute[]> = {
  outside: [
    r('Fog', 'stop right away', [0, 0.7]),
    r('1 Step', 'one step, then slant in', [0, 0.6], [13, 7]),
    r('Shallow Cross', 'cross low, all the way over', [3.4, 1.8], [20, 3], [34, 3.6]),
    r('Lunch', 'in at 5', [0, 5], [14, 5]),
    r('Snap', 'fake in at 5, come back out', [0, 5], [3, 5], [3, 4.4], [-6, 4.4]),
    r('Slant', 'slant in at 6', [0, 6], [13.5, 12.6]),
    r('Hitch', 'stop at 6', [0, 6.2]),
    r('Scout', 'angle in, stop at 6', [7.9, 6.3]),
    r('Joker', 'angle in, stop at 6', [7.4, 6]),
    r('Bar', 'bend out, stop at 6', [-2.6, 0.8], [-4.6, 2.8], [-5.7, 6]),
    r('Skinny', 'angle in at 8', [0, 8], [12, 14]),
    r('Mercury', 'stop at 9', [0, 9.2]),
    r('Thin', 'angle in at 10', [0, 10.4], [12.3, 17]),
    r('Switch Sit', 'cut inside, stop at 10', [4.4, 3.4], [4.4, 10]),
    r('Venus', 'cut inside, then out at 11', [4.4, 3.4], [4.4, 10], [3.2, 11.2], [-8, 11.4]),
    r('Hook', 'up 12, come back in', [0, 12], [2, 10.4]),
    r('Orbit', 'out at 12', [0, 11], [-1, 12], [-8, 12]),
    r('Basic', 'in at 12', [0, 12], [20, 12]),
    r('Curl', 'up 10, angle in, come back', [0, 10], [9.6, 14], [10.1, 12.6]),
    r('Lunch & Go', 'fake in at 5, then go deep', [0, 5], [1.8, 5], [0.4, 6.6], [-1.4, 9.6], [-2.4, 13], [-2.6, 34]),
    r('Thick', 'angle in at 12', [0, 12.5], [18.5, 23.4]),
    r('Stow / Mars', 'up 15, come back out', [0, 15], [-0.8, 13]),
    r('In', 'in at 15', [0, 15], [20, 15]),
    r('Shake', 'post at 11, then corner', [0, 11], [4.5, 13.4], [-6, 23]),
    r('Comet', 'cut inside, then corner at 13', [4.4, 3.4], [4.4, 13], [-3.2, 19], [-9, 20.5]),
    r('Deep In', 'in at 18', [0, 18], [20, 18]),
    r('Chief', 'up 20, come back out', [0, 20], [-0.8, 18.4]),
    r('Home Run', 'post at 15', [0, 15], [20, 29.5]),
    r('Switch Seam', 'cut inside, then go deep', [4.4, 3.4], [4.4, 34]),
    r('Jet', 'go deep', [0, 34]),
  ],
  inside: [
    r('Park', 'cross low, stop on the far side', [12, 1.6], [23.5, 2.4]),
    r('Short Cross', 'cross low, stop on the far side', [12, 1.8], [23, 2.8]),
    r('Shallow / Drive', 'cross low, all the way over', [12, 1.9], [23, 2.8], [30, 3.1]),
    r('Flat', 'out to the flat', [-3, 1.4], [-7, 2.6], [-11.5, 3.1]),
    r('Lunch', 'in at 5', [0, 5], [14, 5]),
    r('Stick', 'stop at 5', [1.4, 2], [1.4, 5]),
    r('Juke', 'angle to the middle, stop at 5', [11.7, 5.4]),
    r('Choice', 'stop at 6', [0, 6.2]),
    r('Late', 'bend out at 6', [0, 4], [-0.9, 5.6], [-2.6, 6], [-9, 6]),
    r('OTB', 'over the ball, stop at 8', [11.7, 8.3]),
    r('Basic', 'in at 10', [0, 10], [18, 10]),
    r('Sit', 'stop at 11', [0, 11]),
    r('Line', 'long cross to 11', [8, 5], [16, 8.8], [23.5, 11.2]),
    r('Drag', 'long cross to 12', [8, 5.4], [16, 9.6], [22.7, 12.4]),
    r('Cross Hash', 'long cross to 13', [7, 5.8], [14, 10.6], [21, 13.4]),
    r('Corner', 'corner at 8', [0, 8.4], [-6.3, 14.3], [-10, 18]),
    r('Flag', 'corner at 10', [0, 10], [-5.6, 16.3], [-10, 21.4]),
    r('Middle Read', 'post at 10', [0, 10], [4.3, 14.2], [12, 26]),
    r('Deep Over', 'deep cross to 18', [7, 6], [14, 12], [19, 15.6], [23.7, 18]),
    r('Sail', 'up inside, then out at 19', [9.6, 15], [7.6, 17.6], [4.6, 19.1], [0.5, 19.6], [-8, 19.8]),
    r('Seam', 'go deep', [0, 34]),
  ],
  tight: [
    r('Skim', 'behind the line to the far flat', [2.4, -3.2], [11, -3.2], [15, -1.4], [20, 1]),
    r('Arrow', 'out to the flat', [-3, 1], [-7.4, 1.9], [-13, 2.3]),
    r('Park', 'cross low, stop past the ball', [0.4, 1.4], [2, 2.6], [10.3, 2.6]),
    r('Drive', 'cross low, a little farther', [0.4, 1.4], [2, 2.6], [14.5, 2.6]),
    r('Shallow', 'cross low, all the way over', [0.4, 1.4], [2, 2.6], [19.4, 2.6], [28, 3]),
    r('Strike', 'angle in, then back out at 5', [5.2, 4.8], [-4, 4.6]),
    r('Center', 'stop over the ball at 5', [5.6, 5.2]),
    r('Juke', 'angle in, stop at 5', [5.2, 5]),
    r('Jerk', 'angle in, then up the middle', [5.6, 5.4], [5.6, 14]),
    r('Spat', 'bend out, sit at 5', [-3, 1.6], [-5.4, 3.8], [-6, 5], [-8.3, 5]),
    r('Stick', 'break out at 5', [0, 4], [-2, 5], [-7.3, 5.8]),
    r('Banana', 'wide bend out at 7', [-0.6, 3], [-3, 5.6], [-7, 7.2], [-12.5, 7.4]),
    r('OTB', 'over the ball, stop at 9', [6.5, 9]),
    r('Turn', 'up 9, turn out', [0, 8.6], [-1, 9.6], [-5.4, 10.2]),
    r('Line, short', 'angle in, flatten at 9', [6.5, 9], [14.5, 11.5]),
    r('Drag', 'long cross to 10', [12.4, 9], [14.6, 10], [18.7, 10.2]),
    r('Basic', 'in at 11', [0, 11.4], [16, 11.4]),
    r('Corner', 'corner at 7', [0, 7.3], [-4.7, 11.9], [-9, 16.2]),
    r('Flag-Stop', 'corner at 11, then stop', [0, 11.5], [-4, 14.2], [-2.5, 12.5]),
    r('Flag', 'corner at 11', [0, 11.5], [-5.9, 15.5], [-11, 19]),
    r('Corner-Post', 'fake the corner, then post', [0, 7.3], [-2.3, 9.7], [-0.5, 14.2], [5, 28]),
    r('Nod', 'fake Stick, then go deep', [0, 4], [-2, 5], [-7.3, 5.8], [-8.4, 8.4], [-8.9, 13.3], [-8.9, 34]),
    r('Line, deep', 'long bend in to 15', [4, 6], [7.6, 10.6], [10, 15]),
    r('Cross Hash, middle closed', 'long cross under a deep safety', [2.4, 5.8], [14.4, 16.5]),
    r('Cross Hash, middle open', 'go deep between two safeties', [2.4, 2], [2.4, 34]),
    r('Middle Read', 'thin post at 11', [0, 11.5], [1.9, 16.3], [8.2, 32]),
    r('Seam-Sit', 'bend out, then go deep', [-4, 4], [-6.6, 9], [-8, 14], [-8.4, 34]),
    r('Switch Seam-Sit', 'bend wide, then go deep', [-6, 3.4], [-10.4, 8], [-13, 13], [-13.8, 34]),
  ],
  back: [
    r('Wide', 'swing to the sideline', [4, -5.6], [9, -4], [13, -1]),
    r('Flat', 'angle out to 4', [14.5, 4]),
    r('Middle Op', 'through the line, stop at 4', [-2.4, -2.4], [-2.4, 4]),
    r('Spin', 'up 4, then in', [0, -2.4], [0, 4], [-5, 4]),
    r('Spat', 'angle out, sit at 5', [0, -2.4], [4.4, 5]),
    r('Blow / Brees / Gust', 'around the end, sit at 5', [2.8, -4.4], [4.2, -2], [4.4, 5]),
    r('Wheel', 'up the sideline, stop at 9', [5, -4], [9, 1], [10.6, 5], [11.2, 9]),
    r('Rail', 'up the sideline, never stop', [5, -4], [8.4, 1], [10.6, 7], [11.7, 14], [12, 34]),
  ],
};

export const TREE_NAME: Record<TreeId, string> = {
  outside: 'outside receiver', inside: 'inside receiver', tight: 'tight end', back: 'back',
};

/** Picks the route tree from where a player stands: the backfield, tight to the line, in the slot or out wide. */
export function treeFor(f: Formation, id: SkillId): TreeId {
  if (isBack(f, id)) return 'back';
  if (positionOf(f, id) === 'TE') return 'tight';
  return isWidest(f, id) ? 'outside' : 'inside';
}

export const samePick = (a?: PresetPick, b?: PresetPick) => !!a && !!b && a.tree === b.tree && a.name === b.name && a.side === b.side;

/** The path for a preset, starting from where the player stands. */
export function presetPath(f: Formation, id: SkillId, pick: PresetPick): Vec[] | null {
  const preset = ROUTE_TREES[pick.tree].find((route) => route.name === pick.name);
  if (!preset) return null;
  const from = f.spots[id];
  const quarterback = f.spots.QB;
  let origin = from.x;
  let toward = from.x < BALL_X ? 1 : -1;
  const path = [{ ...from }];
  if (pick.side) {
    toward = pick.side === 'left' ? -1 : 1;
    const crosses = (from.x - BALL_X) * toward < -0.5;
    if (crosses) {
      // Sent across the backfield: run the route from the same spot on the other side, passing in front of a QB in the way.
      origin = 2 * BALL_X - from.x;
      if (Math.abs(from.y - quarterback.y) < 2) path.push({ x: quarterback.x, y: quarterback.y + 1.5 });
    }
  }
  const spots = preset.points.map(([x, y]) => ({ x: clamp(origin + toward * x, 1.5, FIELD_WIDTH - 1.5), y }));
  return [...path, ...spots];
}
