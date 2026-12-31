import { describe, expect, it } from 'vitest';
import { lineUp, makeCall } from '../../game/alignment';
import { COVERAGE_IDS } from '../../game/defense';
import { PLAYBOOK } from '../../game/playbook';
import { resolvePlay } from '../../game/resolvePlay';
import { seededRng } from '../../game/rng';
import type { PlayResult } from '../../game/types';
import { playLength } from '../usePlayback';
import { holderAt, looseBallHeight, makeFilm, PLAYER_IDS, trackAt } from './film';
import { poseAt } from './pose';

const results: PlayResult[] = [];
const rng = seededRng(5);
for (let i = 0; i < 2; i++) for (const play of PLAYBOOK) for (const coverage of COVERAGE_IDS) {
  const toGoal = [99, 40, 4][results.length % 3];
  results.push(resolvePlay(play, lineUp(makeCall(coverage, toGoal), play.formation, toGoal), toGoal, rng));
}

describe('3D film', () => {
  it('covers every kind of result', () => {
    expect(new Set(results.map((r) => r.outcome)).size).toBe(5);
  });

  it('gives finite poses, facings and camera positions before, during and after every play', { timeout: 20_000 }, () => {
    const values: number[] = [];
    for (const r of results) {
      const film = makeFilm(r);
      expect(film.focus.length).toBe(r.ball.length);
      for (const frame of [-20, -1, 0, 0.5, film.last / 2, film.last, film.last + 18]) for (const id of PLAYER_IDS) {
        values.push(...Object.values(poseAt(film, id, frame)));
        const at = trackAt(r.tracks[id], frame);
        values.push(at.x, at.y);
      }
      for (const id of PLAYER_IDS) values.push(...film.actors[id].yaw);
    }
    expect(values.filter((v) => !Number.isFinite(v))).toEqual([]);
  });

  it('puts the ball with the player the result says has it', () => {
    for (const r of results) {
      const last = r.ball.length - 1;
      const holder = holderAt(r, last);
      if (r.outcome === 'incomplete') expect(holder).toBeNull();
      if (r.outcome === 'sack') expect(holder).toBe('QB');
      if (r.outcome === 'run') expect(['RB', 'H', 'QB']).toContain(holder);
      if (r.outcome === 'complete') expect(holder).toBe(r.facts.target);
      if (r.outcome === 'interception') expect(holder).toBe(r.facts.nearest);
      if (holder && r.outcome !== 'sack') {
        expect(Math.hypot(r.tracks[holder][last].x - r.ball[last].x, r.tracks[holder][last].y - r.ball[last].y)).toBeLessThan(1);
      }
    }
  });

  it('arcs passes over the line and never puts the ball underground', () => {
    for (const r of results.filter((x) => x.flight)) {
      const { release, arrive } = r.flight!;
      expect(arrive).toBeGreaterThan(release);
      expect(looseBallHeight(r, (release + arrive) / 2)).toBeGreaterThan(1.7);
      for (let f = release; f < arrive + 40; f++) expect(looseBallHeight(r, f)).toBeGreaterThan(0.1);
    }
  });
});

describe('playLength', () => {
  it('keeps the board at 1.5 to 2 seconds and runs 3D in real time', () => {
    expect(playLength(6, 'board', 'live')).toBe(2);
    expect(playLength(3, '3d', 'live')).toBe(3);
    expect(playLength(9, '3d', 'live')).toBe(7);
  });
});
