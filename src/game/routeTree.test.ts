import { describe, expect, it } from 'vitest';
import { makeCall } from './alignment';
import { addStroke, buildCustomPlay, drawingProblem, EMPTY_DRAWING, mirror, setFormation, setPreset } from './customPlay';
import { COVERAGE_IDS } from './defense';
import { BALL_X, BASE_FORMATION, changePackage, formation, FORMATIONS, movePlayer, RECEIVER_IDS } from './formations';
import { resolvePlay } from './resolvePlay';
import { seededRng } from './rng';
import { presetPath, ROUTE_TREES, treeFor, type TreeId } from './routeTree';
import type { PresetPick } from './routeTree';

const { spots } = BASE_FORMATION;
const TREES = Object.keys(ROUTE_TREES) as TreeId[];
const picks = (tree: TreeId): PresetPick[] => ROUTE_TREES[tree].flatMap(({ name }): PresetPick[] =>
  (tree === 'back' ? [{ tree, name, side: 'left' }, { tree, name, side: 'right' }] : [{ tree, name }]));

describe('preset routes', () => {
  it('have their own name in each tree', () => {
    for (const tree of TREES) expect(new Set(ROUTE_TREES[tree].map((x) => x.name)).size).toBe(ROUTE_TREES[tree].length);
  });

  it('are offered by where the player stands', () => {
    expect(RECEIVER_IDS.map((id) => treeFor(BASE_FORMATION, id))).toEqual(['outside', 'inside', 'outside', 'tight', 'back']);
    expect(treeFor(formation('empty'), 'RB')).toBe('inside');
    expect(treeFor(formation('i-form'), 'H')).toBe('back');
    expect(treeFor(changePackage(BASE_FORMATION, '12'), 'H')).toBe('tight');
  });

  it('run from every formation against every coverage', { timeout: 60_000 }, () => {
    const rng = seededRng(3);
    let n = 0;
    for (const f of FORMATIONS) for (const id of RECEIVER_IDS) for (const pick of picks(treeFor(f, id))) {
      const d = setPreset(setFormation(EMPTY_DRAWING, f), id, pick);
      expect(drawingProblem(d)).toBeNull();
      const toGoal = [97, 60, 3][n % 3];
      const result = resolvePlay(buildCustomPlay(d), makeCall(COVERAGE_IDS[n++ % COVERAGE_IDS.length], toGoal, {}, f), toGoal, rng);
      expect(result.tracks[id].every((v) => Number.isFinite(v.x) && Number.isFinite(v.y))).toBe(true);
    }
  });

  it('break toward the middle from either side, and backs go where they are sent', () => {
    const slant: PresetPick = { tree: 'outside', name: 'Slant' };
    expect(presetPath(BASE_FORMATION, 'X', slant)!.at(-1)!.x).toBeGreaterThan(spots.X.x);
    expect(presetPath(BASE_FORMATION, 'Z', slant)!.at(-1)!.x).toBeLessThan(spots.Z.x);
    expect(presetPath(BASE_FORMATION, 'RB', { tree: 'back', name: 'Rail', side: 'left' })!.at(-1)!.x).toBeLessThan(BALL_X - 8);
    expect(presetPath(BASE_FORMATION, 'RB', { tree: 'back', name: 'Rail', side: 'right' })!.at(-1)!.x).toBeGreaterThan(BALL_X + 8);
  });

  it('start over from the new spot when the player moves or the play flips', () => {
    const d = setPreset(EMPTY_DRAWING, 'X', { tree: 'outside', name: 'Slant' });
    const moved = setFormation(d, movePlayer(d.formation, 'X', { x: 45, y: -3 }));
    expect(moved.paths.X!.at(-1)!.x).toBeLessThan(45);
    const back = setPreset(EMPTY_DRAWING, 'RB', { tree: 'back', name: 'Wheel', side: 'left' });
    const flipped = mirror(back);
    expect(flipped.presets.RB!.side).toBe('right');
    const again = setFormation(flipped, flipped.formation).paths.RB!;
    flipped.paths.RB!.forEach((v, i) => expect(again[i].x).toBeCloseTo(v.x));
  });

  it('give way to a drawn route or a handoff, and take over from them', () => {
    const slant: PresetPick = { tree: 'outside', name: 'Slant' };
    const drawn = addStroke(setPreset(EMPTY_DRAWING, 'X', slant), 'X', [spots.X, { x: 5, y: 20 }], 60);
    expect(drawn.presets.X).toBeUndefined();
    expect(setPreset(drawn, 'X', slant).presets.X).toEqual(slant);
    expect(setPreset(drawn, 'X', null).paths.X).toBeUndefined();

    const wheel: PresetPick = { tree: 'back', name: 'Wheel', side: 'left' };
    const handoff = addStroke(setPreset(EMPTY_DRAWING, 'RB', wheel), 'QB', [spots.QB, spots.RB], 60);
    expect(handoff).toMatchObject({ handoffTo: 'RB', paths: {}, presets: {} });
    expect(setPreset(handoff, 'RB', wheel).handoffTo).toBeNull();
  });
});
