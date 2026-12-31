import { EMPTY_DRAWING, type Drawing } from '../game/customPlay';
import { QUARTER_SECONDS } from '../game/constants';
import { BASE_FORMATION } from '../game/formations';
import { finishSnap, newGame, type GameState } from '../game/gameState';
import type { Rng } from '../game/rng';
import type { Formation } from '../game/types';
import type { View } from './usePlayback';

/** Everything needed to pick a game back up. */
export interface SavedGame {
  game: GameState;
  mode: 'playbook' | 'draw';
  formation: Formation;
  drawing: Drawing;
}

export interface Settings {
  view: View;
  /** Used the next time a game starts. */
  quarterSeconds: number;
}

export const QUARTER_CHOICES = [180, 300, 480];
const DEFAULTS: Settings = { view: '3d', quarterSeconds: QUARTER_SECONDS };

// Raise the number when a saved game from an older version could no longer be played.
const GAME_KEY = 'mycoach.game.1';
const SETTINGS_KEY = 'mycoach.settings.1';

/** Used when the browser won't store anything. It lasts until the page closes. */
const memory = new Map<string, string>();

function read(key: string): unknown {
  let text = memory.get(key);
  try {
    text = localStorage.getItem(key) ?? text;
  } catch { /* Storage is blocked. */ }
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  const text = JSON.stringify(value);
  memory.set(key, text);
  try {
    localStorage.setItem(key, text);
  } catch { /* Storage is blocked or full. */ }
}

function forget(key: string) {
  memory.delete(key);
  try {
    localStorage.removeItem(key);
  } catch { /* Storage is blocked. */ }
}

export function startGame(rng: Rng, quarterSeconds: number): SavedGame {
  return { game: newGame(rng, quarterSeconds), mode: 'playbook', formation: BASE_FORMATION, drawing: EMPTY_DRAWING };
}

/** A play counts from the snap, so closing the page in the middle of one can't undo it. A finished game is not kept. */
export function saveGame(saved: SavedGame) {
  if (saved.game.phase === 'final') forget(GAME_KEY);
  else write(GAME_KEY, { ...saved, game: finishSnap(saved.game) });
}

export function loadGame(): SavedGame | null {
  const saved = read(GAME_KEY) as Partial<SavedGame> | null;
  const ok = saved?.game?.score && saved.game.phase && saved.game.quarterSeconds && saved.formation?.spots && saved.drawing?.formation?.spots && saved.mode;
  return ok ? (saved as SavedGame) : null;
}

export function saveSettings(settings: Settings) {
  write(SETTINGS_KEY, settings);
}

export function loadSettings(): Settings {
  const saved = read(SETTINGS_KEY) as Partial<Settings> | null;
  return {
    view: saved?.view === 'board' ? 'board' : '3d',
    quarterSeconds: QUARTER_CHOICES.find((n) => n === saved?.quarterSeconds) ?? DEFAULTS.quarterSeconds,
  };
}
