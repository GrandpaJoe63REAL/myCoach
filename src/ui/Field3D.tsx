import { useEffect, useLayoutEffect, useMemo, useRef, type PointerEvent } from 'react';
import { clamp } from '../game/geometry';
import type { Spot } from '../game/gameState';
import type { PlayResult } from '../game/types';
import { makeFilm } from './three/film';
import { PlayScene } from './three/scene';

interface Props {
  result: PlayResult | undefined;
  spot: Spot;
  frame: number;
  /** Changes on every snap and replay, which puts the camera back behind the QB. */
  run: number;
  hidden: boolean;
  label: string;
  onUnsupported: () => void;
}

/**
 * The play in 3D. It stays mounted while hidden, so the graphics are ready before the first snap.
 */
export function Field3D({ result, spot, frame, run, hidden, label, onUnsupported }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const scene = useRef<PlayScene | null>(null);
  const look = useRef({ turn: 0, tilt: 0 });
  const drag = useRef<{ x: number; y: number } | null>(null);
  const film = useMemo(() => (result ? makeFilm(result) : null), [result]);
  const { possession, ballOn, toGo, down } = spot;

  const draw = useRef(() => {});
  draw.current = () => { if (!hidden && film) scene.current?.draw(frame, look.current.turn, look.current.tilt); };

  useEffect(() => {
    let made: PlayScene;
    try {
      made = new PlayScene();
    } catch {
      onUnsupported();
      return;
    }
    scene.current = made;
    box.current!.append(made.canvas);
    const lost = () => onUnsupported();
    made.canvas.addEventListener('webglcontextlost', lost);
    const watch = new ResizeObserver(([entry]) => {
      made.resize(entry.contentRect.width, entry.contentRect.height);
      draw.current();
    });
    watch.observe(box.current!);
    return () => {
      watch.disconnect();
      made.canvas.removeEventListener('webglcontextlost', lost);
      made.dispose();
      scene.current = null;
    };
    // The scene is made once. onUnsupported only sets state, so the first one is fine to keep.
  }, []);

  useLayoutEffect(() => {
    look.current = { turn: 0, tilt: 0 };
  }, [run]);
  useLayoutEffect(() => {
    if (film) scene.current?.load(film, { possession, ballOn, toGo, down });
  }, [film, possession, ballOn, toGo, down]);
  useLayoutEffect(() => draw.current());

  const move = (e: PointerEvent) => {
    if (!drag.current) return;
    const { turn, tilt } = look.current;
    look.current = {
      turn: turn - (e.clientX - drag.current.x) * 0.006,
      tilt: clamp(tilt + (e.clientY - drag.current.y) * 0.004, -0.17, 1.2),
    };
    drag.current = { x: e.clientX, y: e.clientY };
    draw.current();
  };

  return (
    <div
      ref={box} className="field stage" hidden={hidden} role="img" aria-label={label}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY }; }}
      onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}
    />
  );
}
