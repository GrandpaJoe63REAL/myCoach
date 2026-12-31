import type { Situation } from './defenseAI';
import { PLAYBOOK } from './playbook';
import { pickWeighted, type Rng } from './rng';
import type { CoverageId, Family, PackageId, Play } from './types';

export type OffenseCall = { type: 'play'; play: Play } | { type: 'punt' } | { type: 'fieldGoal' };

/** Plays that punish each coverage. The AI leans on these if you repeat yourself. */
const PUNISHES: Record<CoverageId, Family[]> = {
  cover2: ['pa-seam', 'quick-slants', 'inside-zone'],
  tampa2: ['mesh', 'inside-zone', 'quick-slants'],
  twoMan: ['inside-zone', 'screen', 'mesh'],
  fireZone: ['quick-slants', 'mesh', 'screen'],
  quarters: ['quick-slants', 'inside-zone', 'mesh'],
  cover6: ['pa-seam', 'inside-zone', 'quick-slants'],
  cover3: ['quick-slants', 'pa-seam', 'mesh'],
  manBlitz: ['quick-slants', 'mesh', 'screen'],
  baseMan: ['deep-post', 'screen', 'pa-seam'],
  prevent: ['inside-zone', 'quick-slants', 'mesh'],
};

export const MAX_FIELD_GOAL = 60;
export const fieldGoalDistance = (yardsToGoal: number) => yardsToGoal + 17;

export function playWeights(s: Situation, yourCoverages: CoverageId[]): Record<Family, number> {
  let w: Record<Family, number> = {
    'inside-zone': 34, 'quick-slants': 18, mesh: 16, 'pa-seam': 12, screen: 9, 'deep-post': 8,
  };
  if (s.toGo <= 3) w = { ...w, 'inside-zone': 48, 'pa-seam': 10, 'deep-post': 4 };
  else if (s.down >= 3 || s.toGo >= 12) {
    w = { 'inside-zone': 8, 'quick-slants': 24, mesh: 16, 'pa-seam': 20, screen: 12, 'deep-post': 20 };
  }
  const recent = yourCoverages.slice(-6);
  if (recent.length >= 3) {
    for (const id of new Set(recent)) {
      const share = recent.filter((c) => c === id).length / recent.length;
      for (const play of PUNISHES[id]) w[play] *= 1 + Math.max(0, share - 0.3) * 3;
    }
  }
  return w;
}

/** Big packages for short yardage, receivers when it needs a lot. */
function packageWeight(id: PackageId, s: Situation): number {
  const backsAndEnds = Number(id[0]) + Number(id[1]);
  if (s.toGo <= 2) return [0.2, 0.4, 1, 2, 3, 3][backsAndEnds];
  if (s.toGo >= 8 && s.down >= 2) return [1.5, 2.5, 2, 0.7, 0.1, 0][backsAndEnds];
  return [0.6, 1, 2, 1.3, 0.4, 0.05][backsAndEnds];
}

/** The AI's choice for this down, made before you pick a defense. `s.lead` is from the AI's side. */
export function callOffense(s: Situation, yourCoverages: CoverageId[], rng: Rng): OffenseCall {
  if (s.down === 4) {
    const desperate = s.secondsLeft < 120 && s.lead < 0;
    const inRange = fieldGoalDistance(s.yardsToGoal) <= 55;
    const kickHelps = !desperate || s.lead >= -3;
    if (inRange && kickHelps && !(s.toGo <= 1 && rng() < 0.3)) return { type: 'fieldGoal' };
    const goForIt = desperate || (s.toGo <= 2 && s.yardsToGoal <= 50 && rng() < 0.45);
    if (!goForIt) return { type: 'punt' };
  }
  const family = pickWeighted(rng, playWeights(s, yourCoverages));
  const plays = PLAYBOOK.filter((p) => p.family === family);
  const id = pickWeighted(rng, Object.fromEntries(plays.map((p) => [p.id, packageWeight(p.formation.package, s)])));
  return { type: 'play', play: plays.find((p) => p.id === id)! };
}
