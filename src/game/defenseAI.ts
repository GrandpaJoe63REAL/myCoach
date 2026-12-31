import { makeCall } from './alignment';
import { COVERAGE_IDS, COVERAGES } from './defense';
import { Front } from './line/types';
import { pickWeighted, type Rng } from './rng';
import type { CallRecord, CoverageId, DefenseCall, PlayKind } from './types';

export interface Situation {
  down: number;
  toGo: number;
  yardsToGoal: number;
  /** Your score minus the AI's. */
  lead: number;
  secondsLeft: number;
}

const MEMORY = 8;
const DECAY = 0.85;
/** How often the picture before the snap is a lie. */
const DISGUISE_RATE = 0.4;
const KINDS: PlayKind[] = ['run', 'quick', 'deep', 'screen'];

/** How strongly each coverage answers each play type. */
const COUNTERS: Record<PlayKind, Partial<Record<CoverageId, number>>> = {
  run: { manBlitz: 2.2, baseMan: 1.8, fireZone: 1.6, twoMan: 0.5, quarters: 0.7, tampa2: 0.6, prevent: 0.05 },
  quick: { cover2: 1.6, twoMan: 1.2, baseMan: 2.4, cover3: 0.7, quarters: 0.7, prevent: 0.2 },
  deep: { quarters: 2.2, manBlitz: 1.6, fireZone: 1.5, prevent: 1.8, tampa2: 1.5, cover6: 1.4 },
  screen: { cover2: 1.8, cover3: 1.7, cover6: 1.4, manBlitz: 0.4, fireZone: 0.4, prevent: 0.6 },
};

/** Share of your recent calls by type. Newer calls count for more. */
export function tendencies(history: CallRecord[]): Record<PlayKind, number> {
  const out: Record<PlayKind, number> = { run: 0, quick: 0, deep: 0, screen: 0 };
  const recent = history.slice(-MEMORY).reverse();
  let total = 0;
  recent.forEach((call, i) => {
    const w = DECAY ** i;
    out[call.kind] += w;
    total += w;
  });
  if (total > 0) for (const k of KINDS) out[k] /= total;
  return out;
}

/** The play type the AI is sitting on, once the pattern is clear. */
export function findFocus(history: CallRecord[]): PlayKind | null {
  if (history.length < 3) return null;
  const last = history.slice(-3);
  if (last.every((c) => c.kind === last[0].kind)) return last[0].kind;
  if (history.length < 5) return null;
  const share = tendencies(history);
  return KINDS.find((k) => share[k] >= 0.6) ?? null;
}

export function coverageWeights(s: Situation, history: CallRecord[]): Record<CoverageId, number> {
  let w: Record<CoverageId, number> = {
    manBlitz: 9, baseMan: 18, cover2: 11, tampa2: 7, twoMan: 7, cover3: 19, fireZone: 8, quarters: 12, cover6: 8, prevent: 1,
  };
  if (s.down >= 3) {
    if (s.toGo <= 3) w = { manBlitz: 24, baseMan: 30, cover2: 8, tampa2: 2, twoMan: 6, cover3: 12, fireZone: 12, quarters: 3, cover6: 3, prevent: 0 };
    else if (s.toGo <= 7) w = { manBlitz: 14, baseMan: 18, cover2: 14, tampa2: 6, twoMan: 12, cover3: 10, fireZone: 14, quarters: 6, cover6: 6, prevent: 0 };
    else w = { manBlitz: 8, baseMan: 7, cover2: 12, tampa2: 16, twoMan: 12, cover3: 10, fireZone: 9, quarters: 14, cover6: 8, prevent: 6 };
  } else if (s.toGo >= 12) {
    w = { manBlitz: 7, baseMan: 10, cover2: 14, tampa2: 14, twoMan: 8, cover3: 18, fireZone: 8, quarters: 14, cover6: 8, prevent: 2 };
  }
  // Late, protecting a lead, the AI plays soft. Near its goal line it cannot.
  if (s.secondsLeft < 60 && s.lead < 0 && s.lead >= -8) w.prevent += 30;
  if (s.yardsToGoal <= 15) {
    w.prevent = 0;
    w.manBlitz *= 1.4;
    w.baseMan *= 1.3;
  }

  const share = tendencies(history);
  const trust = Math.min(1, history.length / 4);
  for (const kind of KINDS) {
    const excess = Math.max(0, share[kind] - 0.35) * trust;
    for (const [id, factor] of Object.entries(COUNTERS[kind]) as [CoverageId, number][]) {
      w[id] *= factor ** (excess * 2.2);
    }
  }
  return w;
}

/** Lines up like a coverage with a different number of deep safeties, then rotates at the snap. */
function pickDisguise(actual: CoverageId, rng: Rng): CoverageId {
  const looks = COVERAGE_IDS.filter((id) => id !== 'prevent' && COVERAGES[id].shell !== COVERAGES[actual].shell);
  return looks[Math.floor(rng() * looks.length)];
}

/** Blitzes like to cover up the middle of the line. Coverages with extra help deep use three down linemen. */
const FRONTS: Partial<Record<CoverageId, Record<Front, number>>> = {
  manBlitz: { Odd: 0, Even: 50, Bear: 50 },
  baseMan: { Odd: 20, Even: 65, Bear: 15 },
  fireZone: { Odd: 55, Even: 45, Bear: 0 },
  prevent: { Odd: 60, Even: 40, Bear: 0 },
};
const USUAL_FRONT: Record<Front, number> = { Odd: 30, Even: 70, Bear: 0 };

/** Picks the defense before the player calls a play, so it can never peek. */
export function callDefense(s: Situation, history: CallRecord[], rng: Rng): DefenseCall {
  return dressUp(pickWeighted(rng, coverageWeights(s, history)), s.yardsToGoal, findFocus(history), rng);
}

/** Gives a coverage its front, and sometimes a disguise. */
export function dressUp(coverage: CoverageId, yardsToGoal: number, focus: PlayKind | null, rng: Rng): DefenseCall {
  const front = pickWeighted(rng, FRONTS[coverage] ?? USUAL_FRONT);
  const disguised = coverage !== 'prevent' && rng() < DISGUISE_RATE;
  // It lines up against the base formation until you show it another one.
  return makeCall(coverage, yardsToGoal, { focus, front, shown: disguised ? pickDisguise(coverage, rng) : coverage });
}
