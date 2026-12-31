import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, Points, PointsMaterial, SRGBColorSpace } from 'three';
import { FRAME_DT } from '../../game/constants';
import type { Vec } from '../../game/types';

/** A soft round glow, used for lamps and camera flashes. */
export function glowTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, '#ffffff');
  fade.addColorStop(0.12, '#ffffffc0');
  fade.addColorStop(0.4, '#ffffff28');
  fade.addColorStop(1, '#ffffff00');
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}

const PAPERS = 420;
const FALL = 1.5; // yards per second
const DRAG = 1.1;

/** Paper in the scoring team's colors. Where every piece is depends only on the time, so replays and skips work. */
export class Confetti {
  readonly points: Points<BufferGeometry, PointsMaterial>;
  private seeds = Array.from({ length: PAPERS }, () => {
    const turn = Math.random() * Math.PI * 2;
    const out = 2 + Math.random() * 9;
    return { x: Math.cos(turn) * out, z: Math.sin(turn) * out, up: 7 + Math.random() * 11, sway: Math.random() * 6, late: Math.random() * 0.35 };
  });

  constructor() {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(PAPERS * 3), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(PAPERS * 3), 3));
    this.points = new Points(g, new PointsMaterial({ size: 0.24, vertexColors: true, toneMapped: false }));
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  dress(colors: string[]) {
    const at = this.points.geometry.getAttribute('color');
    const mixed = colors.map((c) => new Color(c));
    for (let i = 0; i < PAPERS; i++) at.setXYZ(i, ...(mixed[i % mixed.length].toArray() as [number, number, number]));
    at.needsUpdate = true;
  }

  /** `frames` counts from the score. Before that there is nothing to see. */
  place(frames: number, from: Vec) {
    this.points.visible = frames > 0;
    if (frames <= 0) return;
    const at = this.points.geometry.getAttribute('position');
    this.seeds.forEach((s, i) => {
      const t = Math.max(0, frames * FRAME_DT - s.late);
      const burst = (1 - Math.exp(-DRAG * t)) / DRAG;
      const y = 1 + s.up * burst - FALL * t - 1.6 * t * t * Math.exp(-t);
      at.setXYZ(i, from.x + s.x * burst + Math.sin(t * 3 + s.sway) * 0.3, t > 0 ? Math.max(0.06, y) : -1, -from.y + s.z * burst);
    });
    at.needsUpdate = true;
  }
}

const FLASHES = 9;

/** Cameras going off in the crowd. `seat` picks a random place in the stands. */
export class Flashes {
  readonly points: Points<BufferGeometry, PointsMaterial>;

  constructor(private seat: () => [number, number, number]) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(FLASHES * 3), 3));
    this.points = new Points(g, new PointsMaterial({
      map: glowTexture(), size: 3.4, color: '#eaf4ff', transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false,
    }));
    this.points.frustumCulled = false;
  }

  /** Each flash lasts a few pictures, then another goes off somewhere else. */
  twinkle() {
    const at = this.points.geometry.getAttribute('position');
    for (let i = 0; i < FLASHES; i++) {
      const luck = Math.random();
      if (luck < 0.06) at.setXYZ(i, ...this.seat());
      else if (luck < 0.3) at.setXYZ(i, 0, -50, 0);
    }
    at.needsUpdate = true;
  }
}
