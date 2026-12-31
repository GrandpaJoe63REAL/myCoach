import { useCallback, useEffect, useRef, useState } from 'react';
import { FRAME_DT } from '../game/constants';
import { clamp, mix } from '../game/geometry';
import type { PlayerId, PlayResult, Vec } from '../game/types';

export type Speed = 'live' | 'slow';
export type View = '3d' | 'board';

/** Seconds before the snap and after the whistle. Only the 3D view uses them. */
const LEAD = 1;
const TAIL = 0.9;
/** A touchdown stays on screen longer, for the celebration. */
const TOUCHDOWN_TAIL = 2.6;

/**
 * The board squeezes any play into 1.5 to 2 seconds. In 3D it runs in real time,
 * except that very long plays speed up.
 */
export function playLength(seconds: number, view: View, speed: Speed): number {
  if (view === 'board') return speed === 'slow' ? seconds * 1.7 : clamp(seconds * 0.55, 1.5, 2);
  const live = seconds <= 5 ? seconds : 5 + (seconds - 5) * 0.5;
  return speed === 'slow' ? live * 2 : live;
}

/**
 * Plays a result's frames. In 3D the frame starts below 0, while everyone is set,
 * and runs past the last one, for the tackle. Changing the view mid-play does not restart it.
 */
export function usePlayback(result: PlayResult | undefined, run: number, speed: Speed, view: View, paused: boolean, onDone: () => void) {
  // A saved game can open on a play that is already over.
  const [frame, setFrame] = useState(() => (result ? result.ball.length - 1 : 0));
  const done = useRef(onDone);
  done.current = onDone;
  const viewNow = useRef(view);
  viewNow.current = view;
  const pausedNow = useRef(paused);
  pausedNow.current = paused;
  const finish = useRef(() => {});

  useEffect(() => {
    if (!result || run === 0) return;
    const last = result.ball.length - 1;
    const length = playLength(last * FRAME_DT, viewNow.current, speed);
    const full = viewNow.current === '3d';
    const first = full ? -LEAD / FRAME_DT : 0;
    const end = last + (full ? (result.touchdown ? TOUCHDOWN_TAIL : TAIL) / FRAME_DT : 0);
    let start = 0;
    let before = 0;
    let raf = 0;
    finish.current = () => {
      finish.current = () => {};
      cancelAnimationFrame(raf);
      setFrame(end);
      done.current();
    };
    const tick = (now: number) => {
      start ||= now;
      if (pausedNow.current) start += now - (before || now);
      before = now;
      const seconds = (now - start) / 1000 - (full ? LEAD : 0);
      // The lead-in always runs at normal speed. The play and the tackle use the chosen speed.
      const at = seconds < 0 ? seconds / FRAME_DT : (seconds / length) * last;
      if (at >= end) return finish.current();
      setFrame(at);
      raf = requestAnimationFrame(tick);
    };
    setFrame(first);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [result, run, speed]);

  const skip = useCallback(() => finish.current(), []);
  return { frame, skip };
}

const at = (track: Vec[], frame: number) => {
  const f = clamp(frame, 0, track.length - 1);
  const i = Math.floor(f);
  return mix(track[i], track[Math.min(i + 1, track.length - 1)], f - i);
};

export function sampleFrame(result: PlayResult, frame: number) {
  const players = {} as Record<PlayerId, Vec>;
  for (const id of Object.keys(result.tracks) as PlayerId[]) players[id] = at(result.tracks[id], frame);
  return { players, ball: at(result.ball, frame) };
}
