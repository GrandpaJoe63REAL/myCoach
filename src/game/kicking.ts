import { clamp } from './geometry';
import { between, type Rng } from './rng';

export function fieldGoalChance(distance: number): number {
  return clamp(0.99 - (Math.max(0, distance - 20) / 40) ** 2 * 0.62, 0.05, 0.99);
}

/** Net yards on a punt, including the return. */
export const puntYards = (rng: Rng) => Math.round(between(rng, 34, 49));
