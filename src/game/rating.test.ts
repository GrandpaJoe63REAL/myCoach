import { describe, expect, it } from 'vitest';
import { COVERAGE_IDS } from './defense';
import { PLAYBOOK } from './playbook';
import { PLAYBOOK_AVERAGE, ratePlay, SITUATIONS } from './rating';

const play = (id: string) => PLAYBOOK.find((p) => p.id === id)!;

describe('play ratings', () => {
  it('give the same play the same rating, with a chance for every coverage and situation', () => {
    const a = ratePlay(play('gun-doubles:mesh'), 20, 10);
    expect(ratePlay(play('gun-doubles:mesh'), 20, 10)).toEqual(a);
    for (const { id } of SITUATIONS) {
      const all = [a.overall[id], a.expected[id], ...COVERAGE_IDS.map((c) => a.coverages[c].chances[id])];
      expect(all.every((n) => n >= 0 && n <= 1)).toBe(true);
    }
  });

  it('agree with how the game plays', { timeout: 20_000 }, () => {
    const run = ratePlay(play('gun-doubles:inside-zone'), 60, 30);
    expect(run.coverages.prevent.chances.first).toBeGreaterThan(run.coverages.manBlitz.chances.first + 0.3);
    expect(run.expected.first).toBeLessThan(run.overall.first);
    expect(run.overall.long).toBeLessThan(run.overall.first);
  });

  it('compare against a true playbook average', { timeout: 60_000 }, () => {
    const all = PLAYBOOK.map((p) => ratePlay(p, 14, 1).overall);
    for (const { id } of SITUATIONS) {
      const mean = all.reduce((sum, r) => sum + r[id], 0) / all.length;
      expect(Math.abs(mean - PLAYBOOK_AVERAGE[id])).toBeLessThan(0.04);
    }
  });
});
