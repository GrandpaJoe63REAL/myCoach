import { useEffect, useState } from 'react';
import { rateInSteps, STEPS, type PlayRating } from '../game/rating';
import type { Play } from '../game/types';

/** Time to work in one go before letting the page draw. */
const SLICE_MS = 10;
/** A pause after each change, so dragging a route doesn't start a rating for every inch. */
const SETTLE_MS = 350;
const KEEP = 60;

const done = new Map<string, PlayRating>();

/** The same for two plays that run the same, whatever they are called. */
const keyOf = ({ formation, routes, carrier, kind, reads, alert }: Play) =>
  JSON.stringify([formation.package, formation.spots, routes, carrier, kind, reads, alert]);

function remember(key: string, rating: PlayRating) {
  done.set(key, rating);
  if (done.size > KEEP) done.delete(done.keys().next().value!);
}

/** Works out a play's rating in the background. `progress` runs from 0 to 1. */
export function useRating(play: Play | null, wait = SETTLE_MS): { rating: PlayRating | null; progress: number } {
  const key = play && keyOf(play);
  const [state, setState] = useState<{ key: string; progress: number } | null>(null);

  useEffect(() => {
    if (!play || !key || done.has(key)) return;
    const steps = rateInSteps(play);
    let count = 0;
    let timer = setTimeout(function work() {
      const stop = performance.now() + SLICE_MS;
      while (performance.now() < stop) {
        const step = steps.next();
        if (step.done) {
          remember(key, step.value);
          setState({ key, progress: 1 });
          return;
        }
        count++;
      }
      setState({ key, progress: count / STEPS });
      timer = setTimeout(work, 4);
    }, wait);
    return () => clearTimeout(timer);
    // The key stands for everything about the play that matters.
  }, [key, wait]);

  return { rating: key ? done.get(key) ?? null : null, progress: state && state.key === key ? state.progress : 0 };
}
