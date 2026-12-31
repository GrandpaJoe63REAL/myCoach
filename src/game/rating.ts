import { lineUp } from './alignment';
import { COVERAGE_IDS } from './defense';
import { coverageWeights, dressUp, type Situation } from './defenseAI';
import { resolvePlay } from './resolvePlay';
import { seededRng } from './rng';
import type { CallRecord, CoverageId, Play } from './types';

/*
 * Rates a play by running it. Every snap goes through the same code as a real one, with the fronts
 * and disguises the AI uses, so the rating can't promise anything the game won't deliver.
 */

export type SituationId = 'first' | 'short' | 'long';
export interface RatedSituation {
  id: SituationId;
  name: string;
  down: number;
  toGo: number;
  /** Yards that count as a success: 4 on first down, or the whole distance on third. */
  need: number;
}
export const SITUATIONS: RatedSituation[] = [
  { id: 'first', name: '1st & 10', down: 1, toGo: 10, need: 4 },
  { id: 'short', name: '3rd & 3', down: 3, toGo: 3, need: 3 },
  { id: 'long', name: '3rd & 8', down: 3, toGo: 8, need: 8 },
];

/** Plays are rated from your own 40, with room for a long gain. */
export const RATED_FROM = 40;
const TO_GOAL = 100 - RATED_FROM;
export const SNAPS = 100;
/** Snaps per coverage with the AI waiting for this kind of play. */
const EXPECTED_SNAPS = 40;
export const STEPS = COVERAGE_IDS.length * (SNAPS + EXPECTED_SNAPS);

/** What the plays in the playbook average, to compare against. rating.test.ts checks it. */
export const PLAYBOOK_AVERAGE: Chances = { first: 0.49, short: 0.54, long: 0.22 };

export type Chances = Record<SituationId, number>;
export interface CoverageRating {
  /** Chance of success in each situation, 0 to 1. */
  chances: Chances;
  yards: number;
  /** Share of snaps that end in an interception. */
  picked: number;
}
export interface PlayRating {
  coverages: Record<CoverageId, CoverageRating>;
  /** Against everything, weighted by how often the AI calls each coverage. */
  overall: Chances;
  /** The same, once you have called this kind of play so often that the AI is waiting for it. */
  expected: Chances;
}

interface Tally { snaps: number; good: Chances; yards: number; picked: number }
const none = (): Tally => ({ snaps: 0, good: { first: 0, short: 0, long: 0 }, yards: 0, picked: 0 });
const perSituation = (f: (s: RatedSituation) => number): Chances =>
  Object.fromEntries(SITUATIONS.map((s) => [s.id, f(s)])) as Chances;

function weigh(tallies: Record<CoverageId, Tally>, history: CallRecord[]): Chances {
  return perSituation((s) => {
    const now: Situation = { down: s.down, toGo: s.toGo, yardsToGoal: TO_GOAL, lead: 0, secondsLeft: 900 };
    const weights = coverageWeights(now, history);
    let sum = 0;
    let total = 0;
    for (const id of COVERAGE_IDS) {
      sum += (weights[id] * tallies[id].good[s.id]) / tallies[id].snaps;
      total += weights[id];
    }
    return sum / total;
  });
}

/** Rates a play a little at a time, so the page can keep drawing. It always gives the same play the same rating. */
export function* rateInSteps(play: Play, snaps = SNAPS, expectedSnaps = EXPECTED_SNAPS): Generator<undefined, PlayRating> {
  const rng = seededRng(2026);
  const plain = {} as Record<CoverageId, Tally>;
  const waiting = {} as Record<CoverageId, Tally>;
  for (const id of COVERAGE_IDS) {
    plain[id] = none();
    waiting[id] = none();
    for (let i = 0; i < snaps + expectedSnaps; i++) {
      const expects = i >= snaps;
      const tally = (expects ? waiting : plain)[id];
      const r = resolvePlay(play, lineUp(dressUp(id, TO_GOAL, expects ? play.kind : null, rng), play.formation, TO_GOAL), TO_GOAL, rng);
      tally.snaps++;
      tally.yards += r.yards;
      if (r.outcome === 'interception') tally.picked++;
      else for (const s of SITUATIONS) if (r.yards >= s.need) tally.good[s.id]++;
      yield;
    }
  }
  const repeated: CallRecord[] = Array.from({ length: 5 }, () => ({ playId: play.id, kind: play.kind, yards: 0 }));
  return {
    coverages: Object.fromEntries(COVERAGE_IDS.map((id) => {
      const t = plain[id];
      return [id, { chances: perSituation((s) => t.good[s.id] / t.snaps), yards: t.yards / t.snaps, picked: t.picked / t.snaps }];
    })) as PlayRating['coverages'],
    overall: weigh(plain, []),
    expected: weigh(waiting, repeated),
  };
}

export function ratePlay(play: Play, snaps?: number, expectedSnaps?: number): PlayRating {
  const steps = rateInSteps(play, snaps, expectedSnaps);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
