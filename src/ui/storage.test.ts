import { beforeEach, describe, expect, it } from 'vitest';
import { finishSnap, newGame, nextDown, simulateDrive, snapOffense } from '../game/gameState';
import { PLAYBOOK } from '../game/playbook';
import { seededRng } from '../game/rng';
import { EMPTY_DRAWING, setPreset } from '../game/customPlay';
import { loadDraft, loadGame, loadPlays, loadSettings, playFrom, playName, saveDraft, saveGame, savePlays, saveSettings, startGame, type SavedPlay } from './storage';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  } as Storage;
});

describe('saved games', () => {
  it('come back the same at every step of a game, and are dropped when it ends', () => {
    const rng = seededRng(8);
    const saved = startGame(rng, 180);
    let game = saved.game;
    let steps = 0;
    while (game.phase !== 'final' && steps++ < 400) {
      saveGame({ ...saved, game });
      expect(loadGame()!.game).toEqual(finishSnap(game));
      // Keep playing from the loaded copy, so anything lost on the way would show.
      const loaded = loadGame()!.game;
      if (game.phase === 'call') game = loaded.possession === 'ai' ? simulateDrive(loaded, rng) : snapOffense(loaded, PLAYBOOK[steps % PLAYBOOK.length], rng);
      else if (game.phase === 'choice') game = simulateDrive(loaded, rng);
      else game = nextDown(loaded, rng);
    }
    expect(game.phase).toBe('final');
    saveGame({ ...saved, game });
    expect(loadGame()).toBeNull();
  });

  it('count a play from the snap', () => {
    const rng = seededRng(3);
    const saved = startGame(rng, 300);
    saveGame({ ...saved, game: snapOffense(saved.game, PLAYBOOK[0], rng) });
    expect(loadGame()!.game.phase).toBe('result');
    expect(loadGame()!.game.yourCalls.length).toBe(1);
  });

  it('are ignored when they are damaged', () => {
    saveGame(startGame(seededRng(1), 300));
    const [key] = store.keys();
    for (const bad of ['{', '{}', 'null', '{"game":{}}']) {
      store.set(key, bad);
      expect(loadGame()).toBeNull();
    }
  });
});

describe('settings', () => {
  it('are remembered, and fall back to the defaults', () => {
    expect(loadSettings()).toEqual({ view: '3d', quarterSeconds: 300 });
    saveSettings({ view: 'board', quarterSeconds: 480 });
    expect(loadSettings()).toEqual({ view: 'board', quarterSeconds: 480 });
  });

  it('set how long every quarter lasts', () => {
    const rng = seededRng(4);
    let game = newGame(rng, 180);
    expect(game.clock).toBe(180);
    while (game.quarter === 1) {
      if (game.phase === 'call') game = finishSnap(snapOffense(game, PLAYBOOK[0], rng));
      else if (game.phase === 'choice') game = simulateDrive(game, rng);
      else game = nextDown(game, rng);
    }
    expect(game.clock).toBeLessThanOrEqual(180);
  });
});

describe('saved plays', () => {
  const drawing = { ...setPreset(EMPTY_DRAWING, 'X', { tree: 'outside', name: 'Slant' }), alert: { id: 'X', look: 'soft' } as const };
  const saved = (id: string, name: string): SavedPlay => ({ id, name, drawing });

  it('come back with their reads and alert, ready to call in a game', () => {
    expect(loadPlays()).toEqual([]);
    expect(savePlays([saved('a', 'Zip'), saved('b', 'Zap')])).toBe(true);
    const play = playFrom(loadPlays()[1]);
    expect(play).toMatchObject({ id: 'mine:b', name: 'Zap', alert: { id: 'X', look: 'soft' } });
    const rng = seededRng(2);
    const game = snapOffense(newGame(rng), play, rng);
    expect(game.report?.play?.name).toBe('Zap');
    saveGame({ ...startGame(rng, 300), game, mode: 'mine' });
    expect(loadGame()).toMatchObject({ mode: 'mine', game: { report: { play: { name: 'Zap' } } } });
  });

  it('skip damaged entries and say when nothing can be stored', () => {
    savePlays([saved('a', 'Zip')]);
    const [key] = store.keys();
    store.set(key, JSON.stringify([{ id: 'x' }, null, saved('a', 'Zip')]));
    expect(loadPlays().map((p) => p.name)).toEqual(['Zip']);
    localStorage.setItem = () => { throw new Error('full'); };
    expect(savePlays([])).toBe(false);
  });

  it('never share a name', () => {
    const plays = [saved('a', 'Zip'), saved('b', 'Play 3')];
    expect(playName(' Zap ', plays)).toBe('Zap');
    expect(playName('zip', plays)).toBe('zip 2');
    expect(playName('Zip', plays, 'a')).toBe('Zip');
    expect(playName('', plays)).toBe('Play 4');
  });

  it('keep what was on the board', () => {
    expect(loadDraft()).toEqual({ drawing: EMPTY_DRAWING, name: '', editing: null });
    saveDraft({ drawing, name: 'Half done', editing: 'a' });
    expect(loadDraft()).toEqual({ drawing, name: 'Half done', editing: 'a' });
  });
});
