import { describe, expect, it } from 'vitest';
import { lineUp, makeCall } from './alignment';
import { buildCustomPlay, EMPTY_DRAWING, setFormation, setPreset } from './customPlay';
import { COVERAGE_IDS } from './defense';
import { explain } from './explain';
import { formation } from './formations';
import { PLAYBOOK } from './playbook';
import { alertIsOn, moveRead, progression, readsOf, readsText } from './progression';
import { resolvePlay } from './resolvePlay';
import { seededRng } from './rng';
import type { CoverageId, Play, SkillId } from './types';

const passes = PLAYBOOK.filter((p) => !p.carrier);
const against = (play: Play, c: CoverageId, shown = c) => lineUp(makeCall(c, 60, { shown }), play.formation, 60);
const share = (play: Play, c: CoverageId, id: SkillId, n = 80) => {
  const rng = seededRng(6);
  const thrown = Array.from({ length: n }, () => resolvePlay(play, against(play, c), 60, rng).facts.target).filter(Boolean);
  return thrown.filter((t) => t === id).length / thrown.length;
};
const drawn = () => {
  let d = setPreset(EMPTY_DRAWING, 'X', { tree: 'outside', name: 'Slant' });
  d = setPreset(d, 'Z', { tree: 'outside', name: 'Jet' });
  return setPreset(d, 'H', { tree: 'inside', name: 'Stick' });
};

describe('progressions', () => {
  it('cover every receiver on every pass in the playbook, and no runs', () => {
    for (const p of PLAYBOOK) {
      const receivers = Object.keys(p.routes).filter((id) => id !== 'QB').sort();
      if (p.carrier) expect(readsText(p)).toBe('');
      else {
        expect([...(p.reads ?? []), ...(p.alert ? [p.alert.id] : [])].sort()).toEqual(receivers);
        expect([...readsOf(p)].sort()).toEqual(receivers);
      }
    }
  });

  it('suggest whoever comes open first, and follow changes to the routes', () => {
    const d = drawn();
    expect(readsOf(buildCustomPlay(d))).toEqual(['X', 'H', 'Z']);
    const mine = { ...d, reads: ['Z', 'X', 'H'] as SkillId[] };
    expect(readsOf(buildCustomPlay(mine))).toEqual(['Z', 'X', 'H']);
    expect(readsOf(buildCustomPlay(setPreset(mine, 'X', null)))).toEqual(['Z', 'H']);
    expect(readsOf(buildCustomPlay(setPreset(mine, 'TE', { tree: 'tight', name: 'Stick' })))).toEqual(['Z', 'X', 'H', 'TE']);
    expect(moveRead(['Z', 'X', 'H'], 'X', -1)).toEqual(['X', 'Z', 'H']);
    expect(moveRead(['Z', 'X', 'H'], 'Z', -1)).toEqual(['Z', 'X', 'H']);
  });

  it('decide where the ball goes', { timeout: 20_000 }, () => {
    const slants: Play = { ...PLAYBOOK.find((p) => p.id === 'gun-doubles:quick-slants')!, alert: undefined };
    const everywhere = (reads: SkillId[], id: SkillId) => COVERAGE_IDS.reduce((sum, c) => sum + share({ ...slants, reads }, c, id, 20), 0) / COVERAGE_IDS.length;
    // Averaged over the receivers, because one who is never open doesn't get the ball in any order.
    let gain = 0;
    for (const id of ['X', 'H', 'Z'] as SkillId[]) {
      const rest = readsOf(slants).filter((o) => o !== id);
      gain += (everywhere([id, ...rest], id) - everywhere([...rest, id], id)) / 3;
    }
    expect(gain).toBeGreaterThan(0.25);
  });
});

describe('alerts', () => {
  const play: Play = { ...buildCustomPlay(drawn()), alert: { id: 'Z', look: 'none-high' } };

  it('go first only when the defense shows the look, disguised or not', () => {
    expect(progression(play, against(play, 'manBlitz'))).toMatchObject({ alert: 'Z', order: ['Z', 'X', 'H'] });
    expect(progression(play, against(play, 'cover2'))).toMatchObject({ alert: null, order: ['X', 'H', 'Z'] });
    expect(progression(play, against(play, 'cover2', 'manBlitz')).alert).toBe('Z');
    expect(progression(play, against(play, 'manBlitz', 'cover2')).alert).toBeNull();
  });

  it('read safeties and cushions the way the board shows them', () => {
    const f = play.formation;
    const on = (look: 'one-high' | 'two-high' | 'press' | 'soft', c: CoverageId) => alertIsOn({ id: 'X', look }, f, against(play, c));
    expect([on('one-high', 'cover3'), on('one-high', 'quarters')]).toEqual([true, false]);
    expect([on('two-high', 'quarters'), on('two-high', 'baseMan')]).toEqual([true, false]);
    expect([on('press', 'manBlitz'), on('press', 'cover3')]).toEqual([true, false]);
    expect([on('soft', 'cover3'), on('soft', 'manBlitz')]).toEqual([true, false]);
  });

  it('send the ball there more often when they are on', () => {
    expect(share(play, 'manBlitz', 'Z')).toBeGreaterThan(share({ ...play, alert: undefined }, 'manBlitz', 'Z') + 0.1);
  });

  it('are dropped when the receiver has no route', () => {
    const { Z: _gone, ...routes } = play.routes;
    expect(progression({ ...play, routes }, against(play, 'manBlitz'))).toEqual({ order: ['X', 'H'], alert: null });
  });
});

it('the breakdown never prints a broken read', () => {
  const rng = seededRng(12);
  for (const p of passes) for (const c of ['manBlitz', 'cover3', 'quarters'] as CoverageId[]) {
    const call = against(p, c);
    expect(explain(p, call, resolvePlay(p, call, 60, rng), true)).not.toMatch(/undefined|NaN/);
  }
});

it('works from every formation', () => {
  for (const id of ['empty', 'i-form', 'goal-line']) {
    const d = setPreset(setFormation(EMPTY_DRAWING, formation(id)), 'X', { tree: 'outside', name: 'Slant' });
    expect(readsOf(buildCustomPlay(d))).toEqual(['X']);
  }
});
