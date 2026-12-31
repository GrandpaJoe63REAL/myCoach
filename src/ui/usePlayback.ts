import { useEffect, useRef, useState } from 'react';
import { FRAME_DT } from '../game/constants';
import { clamp, mix } from '../game/geometry';
import type { PlayerId, PlayResult, Vec } from '../game/types';

export type Speed = 'live' | 'slow';

/** Plays a result's frames. Live speed squeezes any play into 1.5 to 2 seconds. */
export function usePlayback(result: PlayResult | undefined, run: number, speed: Speed, onDone: () => void) {
  const [frame, setFrame] = useState(0);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (!result || run === 0) return;
    const last = result.ball.length - 1;
    const seconds = last * FRAME_DT;
    const length = speed === 'slow' ? seconds * 1.7 : clamp(seconds * 0.55, 1.5, 2);
    let start = 0;
    let raf = 0;
    const tick = (now: number) => {
      start ||= now;
      const t = Math.min(1, (now - start) / 1000 / length);
      setFrame(t * last);
      if (t < 1) raf = requestAnimationFrame(tick);
      else done.current();
    };
    setFrame(0);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [result, run, speed]);

  return frame;
}

const at = (track: Vec[], frame: number) => {
  const i = clamp(Math.floor(frame), 0, track.length - 1);
  return mix(track[i], track[Math.min(i + 1, track.length - 1)], frame - i);
};

export function sampleFrame(result: PlayResult, frame: number) {
  const players = {} as Record<PlayerId, Vec>;
  for (const id of Object.keys(result.tracks) as PlayerId[]) players[id] = at(result.tracks[id], frame);
  return { players, ball: at(result.ball, frame) };
}
