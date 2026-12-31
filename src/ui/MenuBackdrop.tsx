import { useEffect, useRef, useState } from 'react';
import { lineUp, makeCall } from '../game/alignment';
import { FRAME_DT } from '../game/constants';
import { COVERAGE_IDS } from '../game/defense';
import type { Spot } from '../game/gameState';
import { PLAYBOOK } from '../game/playbook';
import { resolvePlay } from '../game/resolvePlay';
import type { PlayResult } from '../game/types';
import { PlayLines } from './diagram';
import { makeFilm } from './three/film';
import { PlayScene } from './three/scene';

const SPOT: Spot = { possession: 'you', ballOn: 22, down: 1, toGo: 10 };
const TO_GOAL = 100 - SPOT.ballOn;
const FADE = 0.6;
const LEAD = 2.2;
const TAIL = 1.8;
/** Slow motion, so it stays in the background. */
const PACE = 0.5;

const any = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)];

/** A real play from the game that is worth watching. */
function goodPlay(): PlayResult {
  let result: PlayResult;
  let tries = 0;
  do {
    const play = any(PLAYBOOK);
    result = resolvePlay(play, lineUp(makeCall(any(COVERAGE_IDS), TO_GOAL), play.formation, TO_GOAL), TO_GOAL, Math.random);
  } while (result.yards < 8 && ++tries < 60);
  return result;
}

/** Plays run in slow motion behind the main menu, filmed from the side. Without 3D, it is a play drawn in chalk. */
export function MenuBackdrop() {
  const box = useRef<HTMLDivElement>(null);
  const [flat, setFlat] = useState(false);

  useEffect(() => {
    const holder = box.current!;
    let scene: PlayScene;
    try {
      scene = new PlayScene();
    } catch {
      setFlat(true);
      return;
    }
    const lost = () => setFlat(true);
    scene.canvas.addEventListener('webglcontextlost', lost);
    holder.append(scene.canvas);

    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let start = 0;
    let length = 0;
    let side = 1;
    const next = () => {
      const result = goodPlay();
      scene.load(makeFilm(result), SPOT);
      length = LEAD + ((result.ball.length - 1) * FRAME_DT) / PACE + TAIL;
      side = -side;
      start = 0;
    };
    const show = (seconds: number) => scene.drawFromSide(((seconds - LEAD) * PACE) / FRAME_DT, seconds / length, side);
    const tick = (now: number) => {
      start ||= now;
      const seconds = (now - start) / 1000;
      if (seconds >= length) next();
      else {
        show(seconds);
        scene.canvas.style.opacity = String(Math.min(1, seconds / FADE, (length - seconds) / FADE));
      }
      raf = requestAnimationFrame(tick);
    };
    next();
    const watch = new ResizeObserver(([entry]) => {
      scene.resize(entry.contentRect.width, entry.contentRect.height);
      if (still) show(length * 0.55);
    });
    watch.observe(holder);
    if (!still) raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      watch.disconnect();
      scene.canvas.removeEventListener('webglcontextlost', lost);
      scene.dispose();
    };
  }, []);

  return (
    <div className="backdrop" aria-hidden="true">
      <div ref={box} hidden={flat} />
      {flat && (
        <svg viewBox="0 -240 533 330" preserveAspectRatio="xMidYMid slice">
          <PlayLines play={PLAYBOOK.find((p) => p.family === 'mesh')!} />
        </svg>
      )}
    </div>
  );
}
