import { describe, expect, it } from 'vitest';
import { lineUp, makeCall } from './alignment';
import { addStroke, buildCustomPlay, EMPTY_DRAWING, mirror, setFormation } from './customPlay';
import { COVERAGE_IDS, COVERAGES, DEFENSE_IDS } from './defense';
import { FIELD_WIDTH } from './constants';
import {
  BASE_FORMATION, changePackage, flip, formation, FORMATIONS, labelOf, movePlayer, OFFENSE_IDS, PACKAGE_IDS, PACKAGES,
  playerName, positionOf, RECEIVER_IDS, ruleProblem, SKILL_IDS,
} from './formations';
import { dist } from './geometry';
import { PLAYBOOK, playsFor } from './playbook';
import { resolvePlay } from './resolvePlay';
import { between, seededRng } from './rng';
import type { Formation } from './types';

describe('formations', () => {
  it('are legal, have room between players, and have plays', () => {
    for (const f of FORMATIONS) {
      expect(`${f.name}: ${ruleProblem(f)}`).toBe(`${f.name}: null`);
      expect(playsFor(f.id).length).toBeGreaterThanOrEqual(4);
      for (const a of OFFENSE_IDS) for (const b of OFFENSE_IDS) if (a < b) expect(dist(f.spots[a], f.spots[b])).toBeGreaterThan(1.2);
    }
    expect(new Set(PLAYBOOK.map((p) => p.id)).size).toBe(PLAYBOOK.length);
  });

  it('puts the right people on the field in every package', () => {
    for (const id of PACKAGE_IDS) {
      const f = changePackage(BASE_FORMATION, id);
      const count = (...kinds: string[]) => RECEIVER_IDS.filter((r) => kinds.includes(positionOf(f, r))).length;
      expect(`${count('RB', 'FB')}${count('TE')}`).toBe(id);
      expect(new Set(SKILL_IDS.map((s) => labelOf(f, s))).size).toBe(6);
      expect(PACKAGES[id].name).toBeTruthy();
    }
  });

  it('names receivers by where they stand', () => {
    expect(SKILL_IDS.map((id) => playerName(BASE_FORMATION, id))).toEqual(
      ['quarterback', 'running back', 'left receiver', 'slot receiver', 'right receiver', 'tight end']);
  });
});

describe('the defense against a formation', () => {
  it('leaves Shotgun Doubles exactly as each coverage draws it', () => {
    for (const c of COVERAGE_IDS) {
      const call = makeCall(c, 90);
      expect(call.look).toEqual(COVERAGES[c].align);
      expect(call.jobs).toEqual(COVERAGES[c].jobs);
    }
  });

  it('covers every receiver in man, stays onside and keeps apart', () => {
    for (const f of [...FORMATIONS, ...FORMATIONS.map(flip)]) for (const c of COVERAGE_IDS) {
      const { look, jobs } = makeCall(c, 90, {}, f);
      const marks = DEFENSE_IDS.flatMap((id) => { const j = jobs[id]; return j.type === 'man' ? [j.on] : []; });
      if (marks.length) expect([...marks].sort()).toEqual([...RECEIVER_IDS].sort());
      for (const a of DEFENSE_IDS) {
        expect(look[a].y).toBeGreaterThan(0.5);
        expect(look[a].x).toBeGreaterThan(0);
        expect(look[a].x).toBeLessThan(FIELD_WIDTH);
        for (const b of DEFENSE_IDS) if (a < b) expect(dist(look[a], look[b])).toBeGreaterThan(1.3);
      }
    }
  });

  it('adds defenders near the ball against big packages and removes them against spread ones', () => {
    const box = (f: Formation) => DEFENSE_IDS.filter((id) => {
      const at = makeCall('cover3', 90, {}, f).look[id];
      return at.y <= 5.8 && Math.abs(at.x - 26) <= 10;
    }).length;
    expect(box(formation('goal-line'))).toBeGreaterThan(box(BASE_FORMATION));
    expect(box(formation('i-form'))).toBeGreaterThan(box(BASE_FORMATION));
    expect(box(formation('empty'))).toBeLessThan(box(BASE_FORMATION));
  });

  it('swaps linebackers for defensive backs against four and five receivers', () => {
    expect(makeCall('cover3', 90, {}, formation('four-wide')).subs).toEqual(['SLB']);
    expect(makeCall('cover3', 90, {}, formation('empty')).subs).toEqual(['SLB', 'WLB']);
    expect(makeCall('cover3', 90).subs).toEqual([]);
  });

  it('lines up the same whichever formation it saw first', () => {
    const f = formation('gun-trips');
    const seen = makeCall('baseMan', 90, { focus: 'run' });
    expect(lineUp(lineUp(seen, formation('goal-line'), 90), f, 90)).toEqual(lineUp(seen, f, 90));
  });
});

describe('building your own formation', () => {
  it('moves players, but not onto each other, past the line or off the field', () => {
    const f = movePlayer(BASE_FORMATION, 'X', { x: 20, y: -7 });
    expect(f.spots.X).toEqual({ x: 20, y: -7 });
    expect(f.name).toBe('Your formation');
    expect(movePlayer(BASE_FORMATION, 'X', BASE_FORMATION.spots.H)).toBe(BASE_FORMATION);
    expect(movePlayer(BASE_FORMATION, 'Z', { x: 80, y: 12 }).spots.Z).toEqual({ x: FIELD_WIDTH - 1.2, y: -0.8 });
    expect(movePlayer(BASE_FORMATION, 'C', { x: 5, y: 0 })).toBe(BASE_FORMATION);
  });

  it('says when a formation would be a penalty', () => {
    expect(ruleProblem(movePlayer(BASE_FORMATION, 'X', { x: 5, y: -3 }))).toMatch(/only 6/);
    expect(ruleProblem(movePlayer(BASE_FORMATION, 'Z', { x: 48, y: 0 }))).toMatch(/TE has a teammate outside/);
  });

  it('carries drawn routes along with the player', () => {
    const d = addStroke(EMPTY_DRAWING, 'X', [BASE_FORMATION.spots.X, { x: 5, y: 12 }], 60);
    const moved = setFormation(d, movePlayer(d.formation, 'X', { x: 12, y: 0 }));
    expect(moved.paths.X![0]).toEqual(moved.formation.spots.X);
    expect(moved.paths.X![1].x).toBeCloseTo(12);
    expect(mirror(mirror(d)).paths.X![1].x).toBeCloseTo(5);
  });

  it('runs a play from any formation, against any coverage', { timeout: 30_000 }, () => {
    const rng = seededRng(9);
    for (let i = 0; i < 90; i++) {
      let f = changePackage(BASE_FORMATION, PACKAGE_IDS[i % PACKAGE_IDS.length]);
      for (const id of OFFENSE_IDS) f = movePlayer(f, id, { x: between(rng, 0, FIELD_WIDTH), y: between(rng, -9, 0) });
      let d = setFormation(EMPTY_DRAWING, f);
      const runner = RECEIVER_IDS[i % 5];
      const { x } = f.spots[runner];
      if (i % 3 === 0) d = addStroke(d, 'QB', [f.spots.QB, f.spots[runner]], 60);
      else d = addStroke(d, runner, [f.spots[runner], { x, y: 8 }, { x: 26, y: 14 }], 60);
      const play = buildCustomPlay(d);
      for (const c of COVERAGE_IDS) for (const toGoal of [97, 60, 3]) {
        const call = makeCall(c, toGoal, { focus: i % 2 ? 'run' : null }, f);
        const r = resolvePlay(play, call, toGoal, rng);
        const sound = Object.values(r.tracks).every((track) =>
          track.length === r.ball.length && track.every((v) => Number.isFinite(v.x) && Number.isFinite(v.y)));
        expect(sound && Number.isFinite(r.yards)).toBe(true);
      }
    }
  });
});
