import { buildCustomPlay, EMPTY_DRAWING, type Drawing } from '../game/customPlay';
import { QUARTER_SECONDS } from '../game/constants';
import { BASE_FORMATION } from '../game/formations';
import { finishSnap, newGame, type GameState } from '../game/gameState';
import type { Rng } from '../game/rng';
import type { Chances } from '../game/rating';
import type { Formation, Play } from '../game/types';
import type { View } from './usePlayback';

/** Where you call plays from: the built-in playbook, your saved plays, or the drawing board. */
export type CallMode = 'playbook' | 'mine' | 'draw';

/** Everything needed to pick a game back up. */
export interface SavedGame {
  game: GameState;
  mode: CallMode;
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
const PLAYS_KEY = 'mycoach.plays.1';
const DRAFT_KEY = 'mycoach.draft.1';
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

/** Returns false when it will be gone once the page closes. */
function write(key: string, value: unknown): boolean {
  const text = JSON.stringify(value);
  memory.set(key, text);
  try {
    localStorage.setItem(key, text);
    return true;
  } catch { /* Storage is blocked or full. */ }
  return false;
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

/** A play you made. Both modes read the same list. */
export interface SavedPlay {
  id: string;
  name: string;
  drawing: Drawing;
  /** Its overall rating, once worked out. */
  rating?: Chances;
}

/** What is on the board in the playbook creator, so leaving never loses it. */
export interface Draft {
  drawing: Drawing;
  name: string;
  /** The saved play being changed. */
  editing: string | null;
}

const isDrawing = (d?: Partial<Drawing>) => !!(d?.formation?.spots && d.paths && d.presets);

export function loadPlays(): SavedPlay[] {
  const saved = read(PLAYS_KEY);
  return Array.isArray(saved) ? (saved as SavedPlay[]).filter((p) => p?.id && p.name && isDrawing(p.drawing)) : [];
}
export const savePlays = (plays: SavedPlay[]): boolean => write(PLAYS_KEY, plays);

export const newPlayId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/** The name you typed, or "Play 3" when you didn't, made different from every other play's. */
export function playName(typed: string, plays: SavedPlay[], except?: string | null): string {
  const taken = new Set(plays.filter((p) => p.id !== except).map((p) => p.name.toLowerCase()));
  const name = typed.trim();
  if (name && !taken.has(name.toLowerCase())) return name;
  for (let n = name ? 2 : plays.length + 1; ; n++) {
    const option = name ? `${name} ${n}` : `Play ${n}`;
    if (!taken.has(option.toLowerCase())) return option;
  }
}

export const playFrom = ({ id, name, drawing }: SavedPlay): Play => buildCustomPlay(drawing, { id: `mine:${id}`, name });

export function loadDraft(): Draft {
  const saved = read(DRAFT_KEY) as Partial<Draft> | null;
  if (!saved || !isDrawing(saved.drawing)) return { drawing: EMPTY_DRAWING, name: '', editing: null };
  return { drawing: saved.drawing!, name: saved.name ?? '', editing: saved.editing ?? null };
}
export const saveDraft = (draft: Draft) => write(DRAFT_KEY, draft);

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
