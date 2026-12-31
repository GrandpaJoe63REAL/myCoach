import { resolvePass } from './passPlay';
import type { Rng } from './rng';
import { resolveRun } from './runPlay';
import type { DefenseCall, Play, PlayResult } from './types';

/** One snap: a play against a defense, from a spot on the field. */
export function resolvePlay(play: Play, call: DefenseCall, yardsToGoal: number, rng: Rng): PlayResult {
  return play.carrier ? resolveRun(play, call, yardsToGoal, rng) : resolvePass(play, call, yardsToGoal, rng);
}
