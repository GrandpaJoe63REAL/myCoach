import { describe, expect, it } from 'vitest';
import { lineUp, makeCall } from './alignment';
import { addStroke, buildCustomPlay, drawingProblem, EMPTY_DRAWING } from './customPlay';
import { COVERAGE_IDS, COVERAGES, DEFENSE_IDS } from './defense';
import { callDefense, coverageWeights, findFocus } from './defenseAI';
import { explain, headline } from './explain';
import {
  applyResult, canPunt, finishSnap, kick, newGame, nextDown, resolveAiKick, simulateDrive, snapDefense, snapOffense,
  takeOverDefense, type GameState,
} from './gameState';
import { completionChance } from './passPlay';
import { BASE_FORMATION } from './formations';
import { PLAYBOOK } from './playbook';
import { resolvePlay } from './resolvePlay';
import { seededRng } from './rng';
import type { CallRecord, CoverageId, DefenseCall, Play, PlayKind, PlayResult } from './types';

const calls = (kind: PlayKind, n: number): CallRecord[] => Array.from({ length: n }, () => ({ playId: kind, kind, yards: 3 }));
const show = (coverage: CoverageId, focus: PlayKind | null = null): DefenseCall =>
  makeCall(coverage, 90, { focus });
const play = (id: string) => PLAYBOOK.find((p) => p.formation === BASE_FORMATION && p.family === id)!;
const average = (p: Play, d: DefenseCall, n = 150) => {
  const rng = seededRng(11);
  let total = 0;
  for (let i = 0; i < n; i++) total += resolvePlay(p, d, 65, rng).yards;
  return total / n;
};
const result = (over: Partial<PlayResult>): PlayResult =>
  ({ formation: BASE_FORMATION, outcome: 'run', yards: 0, touchdown: false, safety: false, facts: {}, tracks: {} as PlayResult['tracks'], ball: [], ...over });

const FORMATION = BASE_FORMATION.spots;

describe('resolvePlay', () => {
  it('gives valid tracks and results for every play, coverage and field position', { timeout: 20_000 }, () => {
    const rng = seededRng(1);
    for (const p of PLAYBOOK) for (const c of COVERAGE_IDS) for (const toGoal of p.formation === BASE_FORMATION ? [99, 60, 20, 3] : [[99, 3], [60, 20]][COVERAGE_IDS.indexOf(c) % 2]) {
      const r = resolvePlay(p, lineUp(show(c), p.formation, toGoal), toGoal, rng);
      const frames = r.ball.length;
      expect(frames).toBeGreaterThan(10);
      for (const track of Object.values(r.tracks)) {
        expect(track.length === frames && track.every((v) => Number.isFinite(v.x) && Number.isFinite(v.y))).toBe(true);
      }
      expect(r.yards).toBeLessThanOrEqual(toGoal);
      expect(r.touchdown).toBe(r.yards === toGoal);
      expect(headline(r)).toBeTruthy();
      expect(explain(p, lineUp(show(c), p.formation, toGoal), r, true)).not.toMatch(/undefined|NaN|Infinity/);
    }
  });

  it('replays the same seed the same way', () => {
    const go = () => resolvePlay(play('mesh'), show('cover3'), 50, seededRng(5));
    expect(go()).toEqual(go());
  });

  it('gives runs more room against a light box', () => {
    expect(average(play('inside-zone'), show('prevent'))).toBeGreaterThan(average(play('inside-zone'), show('manBlitz')) + 2);
  });

  it('makes the counter matter: a defense sitting on your play type does better', { timeout: 20_000 }, () => {
    // Averaged over the coverages it calls most: with a progression, taking away one read can open up another.
    const usual: CoverageId[] = ['baseMan', 'cover2', 'cover3', 'quarters', 'fireZone', 'cover6'];
    const mean = (p: Play, focus: PlayKind | null) => usual.reduce((sum, c) => sum + average(p, show(c, focus), 100), 0) / usual.length;
    for (const id of ['inside-zone', 'pa-seam', 'quick-slants']) expect(mean(play(id), play(id).kind)).toBeLessThan(mean(play(id), null));
  });

  it('completes more passes with more separation', () => {
    expect(completionChance(4, 10, false)).toBeGreaterThan(completionChance(1, 10, false));
    expect(completionChance(3, 10, true)).toBeLessThan(completionChance(3, 10, false));
  });
});

describe('defense', () => {
  it('puts eleven defenders to work in every coverage', () => {
    for (const c of COVERAGE_IDS) {
      expect(Object.keys(COVERAGES[c].align).sort()).toEqual([...DEFENSE_IDS].sort());
      expect(Object.keys(COVERAGES[c].jobs).sort()).toEqual([...DEFENSE_IDS].sort());
    }
  });

  const s = { down: 1, toGo: 10, yardsToGoal: 60, lead: 0, secondsLeft: 900 };
  it('sits on a repeated play type and shifts its coverages', () => {
    expect(findFocus(calls('run', 3))).toBe('run');
    expect(findFocus([...calls('run', 1), ...calls('quick', 1), ...calls('deep', 1)])).toBeNull();
    expect(coverageWeights(s, calls('run', 5)).manBlitz).toBeGreaterThan(coverageWeights(s, []).manBlitz);
  });

  it('uses every coverage except on the wrong down, and disguises some of them', () => {
    const rng = seededRng(2);
    const seen = new Set<string>();
    let lies = 0;
    for (let i = 0; i < 1500; i++) {
      const d = callDefense({ ...s, down: i % 2 ? 1 : 3 }, [], rng);
      seen.add(d.coverage);
      if (d.disguised) {
        lies++;
        expect(d.lookShell).not.toBe(COVERAGES[d.coverage].shell);
      }
    }
    expect([...seen].sort()).toEqual([...COVERAGE_IDS].sort());
    expect(lies / 1500).toBeGreaterThan(0.3);
  });
});

describe('downs and scoring', () => {
  const rng = () => 0.5;
  const start = newGame(seededRng(1));

  it('moves the chains', () => {
    const short = applyResult(start, result({ yards: 4 }), rng).state;
    expect(short).toMatchObject({ down: 2, toGo: 6, ballOn: 29 });
    expect(applyResult(short, result({ yards: 6 }), rng).state).toMatchObject({ down: 1, toGo: 10, ballOn: 35 });
  });

  it('turns the ball over on fourth down, seen from the other side', () => {
    const { state } = applyResult({ ...start, down: 4, toGo: 5, ballOn: 40 }, result({ yards: 2 }), rng);
    expect(state).toMatchObject({ possession: 'ai', ballOn: 58, down: 1 });
  });

  it('scores touchdowns, safeties and field goals', () => {
    expect(applyResult(start, result({ yards: 75, touchdown: true }), rng).state).toMatchObject({ score: { you: 7, ai: 0 }, possession: 'ai', ballOn: 25 });
    expect(applyResult(start, result({ yards: -25, safety: true, outcome: 'sack' }), rng).state.score.ai).toBe(2);
    expect(kick({ ...start, down: 4, ballOn: 80 }, 'fieldGoal', () => 0).score.you).toBe(3);
  });

  it('spots interceptions and end zone touchbacks', () => {
    const pick = result({ outcome: 'interception', returnSpot: 15 });
    expect(applyResult({ ...start, ballOn: 50 }, pick, rng).state).toMatchObject({ possession: 'ai', ballOn: 35 });
    expect(applyResult({ ...start, ballOn: 90 }, { ...pick, returnSpot: 12 }, rng).state.ballOn).toBe(20);
  });

  it('only punts on fourth down', () => {
    expect(canPunt(start)).toBe(false);
    expect(kick({ ...start, down: 4 }, 'punt', rng).possession).toBe('ai');
  });
});

describe('full games', () => {
  const playGame = (seed: number, callDefenseYourself: boolean): GameState => {
    const rng = seededRng(seed);
    let s = newGame(rng);
    for (let i = 0; i < 600 && s.phase !== 'final'; i++) {
      expect(s.ballOn).toBeGreaterThan(0);
      expect(s.ballOn).toBeLessThan(100);
      expect(s.down).toBeLessThanOrEqual(4);
      if (s.phase === 'choice') s = callDefenseYourself ? takeOverDefense(s) : simulateDrive(s, rng);
      else if (s.phase === 'result') s = nextDown(s, rng);
      else if (s.phase === 'live') s = finishSnap(s);
      else if (s.possession === 'ai') {
        s = s.offense?.type === 'play' ? snapDefense(s, COVERAGE_IDS[Math.floor(rng() * COVERAGE_IDS.length)], rng) : resolveAiKick(s, rng);
      } else s = canPunt(s) ? kick(s, 'punt', rng) : snapOffense(s, PLAYBOOK[Math.floor(rng() * PLAYBOOK.length)], rng);
    }
    return s;
  };

  it('always reaches the final whistle', () => {
    for (let seed = 1; seed <= 6; seed++) expect(playGame(seed, seed % 2 === 0).phase).toBe('final');
  });
});

describe('drawn plays', () => {
  it('turns a QB line onto the back into a handoff', () => {
    let d = addStroke(EMPTY_DRAWING, 'QB', [FORMATION.QB, FORMATION.RB], 60);
    expect(d.handoffTo).toBe('RB');
    expect(buildCustomPlay(d)).toMatchObject({ carrier: 'RB', kind: 'run' });
    d = addStroke(d, 'RB', [FORMATION.RB, { x: 40, y: -3 }, { x: 44, y: 6 }], 60);
    expect(resolvePlay(buildCustomPlay(d), show('cover3'), 60, seededRng(3)).outcome).toBe('run');
  });

  it('classifies passes by depth and runs every kind of drawing', () => {
    const deep = addStroke(EMPTY_DRAWING, 'X', [FORMATION.X, { x: 5, y: 25 }], 60);
    expect(buildCustomPlay(deep).kind).toBe('deep');
    const quick = addStroke(EMPTY_DRAWING, 'H', [FORMATION.H, { x: 20, y: 5 }], 60);
    expect(buildCustomPlay(quick).kind).toBe('quick');
    const jet = addStroke(addStroke(EMPTY_DRAWING, 'QB', [FORMATION.QB, FORMATION.H], 60), 'H', [FORMATION.H, { x: 45, y: 4 }], 60);
    const keeper = addStroke(EMPTY_DRAWING, 'QB', [FORMATION.QB, { x: 20, y: 6 }], 60);
    for (const d of [deep, quick, jet, keeper]) for (const c of COVERAGE_IDS) {
      const r = resolvePlay(buildCustomPlay(d), show(c), 60, seededRng(4));
      expect(Number.isFinite(r.yards)).toBe(true);
    }
  });

  it('refuses a rollout with nobody to throw to', () => {
    const d = addStroke(EMPTY_DRAWING, 'QB', [FORMATION.QB, { x: 38, y: -7 }], 60);
    expect(drawingProblem(d)).toMatch(/someone to throw to/);
  });
});
