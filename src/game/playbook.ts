import type { LineId, OffenseId, Play, SkillId, Vec } from './types';

export const LINE_IDS: LineId[] = ['LT', 'LG', 'C', 'RG', 'RT'];
export const SKILL_IDS: SkillId[] = ['QB', 'RB', 'X', 'H', 'Z', 'TE'];
export const OFFENSE_IDS: OffenseId[] = [...LINE_IDS, ...SKILL_IDS];

/** Shotgun with 1 back, 1 tight end and 3 receivers. Every play uses it. */
export const FORMATION: Record<OffenseId, Vec> = {
  LT: { x: 23.1, y: -0.9 }, LG: { x: 24.9, y: -0.8 }, C: { x: 26.7, y: -0.7 },
  RG: { x: 28.5, y: -0.8 }, RT: { x: 30.3, y: -0.9 }, TE: { x: 32.3, y: -0.9 },
  QB: { x: 26.7, y: -5 }, RB: { x: 24.2, y: -5.2 },
  X: { x: 5, y: -0.8 }, H: { x: 14, y: -1.6 }, Z: { x: 48.3, y: -1.2 },
};

const p = (x: number, y: number): Vec => ({ x, y });

export const PLAYBOOK: Play[] = [
  {
    id: 'inside-zone', name: 'Inside Zone', kind: 'run',
    tagline: 'Run it right behind the line. Best against a light box.',
    carrier: 'RB',
    routes: { RB: [p(25.8, -2.6), p(25.8, 1), p(26.4, 9)] },
  },
  {
    id: 'quick-slants', name: 'Quick Slants', kind: 'quick',
    tagline: 'Ball out fast, underneath soft corners.',
    routes: {
      X: [p(5, 2.5), p(16, 7.5), p(23, 9.5)],
      H: [p(14, 1.5), p(23, 7.5), p(28, 10)],
      Z: [p(48.3, 2.5), p(37, 7.5), p(31, 9.5)],
      TE: [p(34, 1.5), p(45, 3)],
    },
  },
  {
    id: 'mesh', name: 'Mesh', kind: 'quick',
    tagline: 'Two crossers rub off man defenders.',
    routes: {
      H: [p(18, 3.2), p(28, 5.6), p(47, 7)],
      TE: [p(30, 3.2), p(24, 4.6), p(6, 6)],
      X: [p(5, 11), p(8, 9)],
      Z: [p(48.3, 11), p(45.5, 9)],
      RB: [p(20, -4), p(12, -1), p(9, 2)],
    },
  },
  {
    id: 'pa-seam', name: 'Play-Action Seam', kind: 'deep', playAction: true,
    tagline: 'Fake the run, then hit the seams behind the linebackers.',
    routes: {
      TE: [p(33, 4), p(35, 12), p(35, 32)],
      H: [p(15.5, 4), p(18, 12), p(18, 32)],
      X: [p(5, 14), p(3, 11.5)],
      Z: [p(48.3, 34)],
    },
  },
  {
    id: 'screen', name: 'RB Screen', kind: 'screen',
    tagline: 'Let the rush come, then throw over it.',
    routes: {
      RB: [p(22.5, -4.6), p(17, -3.8), p(12, -1.6)],
      X: [p(6, 16)],
      H: [p(15, 14)],
      Z: [p(46, 20)],
    },
  },
  {
    id: 'deep-post', name: 'Deep Post', kind: 'deep',
    tagline: 'A shot over the top. Needs time to develop.',
    routes: {
      X: [p(5.5, 13.5), p(25.5, 34)],
      H: [p(14, 8), p(9, 22)],
      Z: [p(48.3, 13.5), p(28, 14.5)],
      TE: [p(34, 2), p(43, 4)],
    },
  },
];
