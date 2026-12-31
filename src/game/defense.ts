import type { Assignment, Coverage, CoverageId, DefenseId, SkillId, Vec } from './types';

export const DEFENSE_IDS: DefenseId[] = ['DE1', 'DT1', 'DT2', 'DE2', 'WLB', 'MLB', 'SLB', 'CB1', 'CB2', 'FS', 'SS'];
export const DEFENSE_LABEL: Record<DefenseId, string> = {
  DE1: 'E', DT1: 'T', DT2: 'T', DE2: 'E', WLB: 'W', MLB: 'M', SLB: 'S', CB1: 'C', CB2: 'C', FS: 'FS', SS: 'SS',
};
export const DEFENSE_NAME: Record<DefenseId, string> = {
  DE1: 'the left end', DT1: 'the defensive tackle', DT2: 'the defensive tackle', DE2: 'the right end',
  WLB: 'the weak-side linebacker', MLB: 'the middle linebacker', SLB: 'the strong-side linebacker',
  CB1: 'the left corner', CB2: 'the right corner', FS: 'the free safety', SS: 'the strong safety',
};

const v = (x: number, y: number): Vec => ({ x, y });
const rush: Assignment = { type: 'rush' };
const man = (on: SkillId): Assignment => ({ type: 'man', on });
const zone = (x: number, y: number, x0: number, x1: number, deep = false): Assignment =>
  ({ type: 'zone', x, y, x0, x1, deep });

const FRONT = { DE1: v(22, 1), DT1: v(25.6, 0.9), DT2: v(28.6, 0.9), DE2: v(32.4, 1) };
const RUSH_FOUR = { DE1: rush, DT1: rush, DT2: rush, DE2: rush };

/** Common pre-snap pictures. Several coverages share each one, which is what makes them hard to read. */
const TWO_HIGH = { ...FRONT, WLB: v(20, 4.6), MLB: v(26.7, 4.8), SLB: v(34, 4.6), CB1: v(5.5, 5), CB2: v(47.8, 5), FS: v(15, 13), SS: v(38.5, 13) };
const ONE_HIGH = { ...FRONT, WLB: v(21, 4.6), MLB: v(28, 4.8), SLB: v(35, 4), CB1: v(5.5, 7), CB2: v(47.8, 7), FS: v(26.7, 14), SS: v(15, 7) };

export const COVERAGES: Record<CoverageId, Coverage> = {
  manBlitz: {
    id: 'manBlitz', name: 'Man Blitz (Cover 0)', family: 'blitz', shell: 'none-high',
    summary: 'Six rushers, man coverage and no deep help.',
    beatenBy: 'slants and crossers, before the rush lands',
    align: { ...FRONT, WLB: v(22, 4), MLB: v(27, 2.8), SLB: v(34.4, 1.8), CB1: v(5.4, 2.6), CB2: v(47.9, 2.6), FS: v(30, 8), SS: v(14.4, 4) },
    jobs: { ...RUSH_FOUR, MLB: rush, SLB: rush, WLB: man('RB'), CB1: man('X'), CB2: man('Z'), SS: man('H'), FS: man('TE') },
  },
  baseMan: {
    id: 'baseMan', name: 'Base Man (Cover 1)', family: 'man', shell: 'one-high',
    summary: 'Man coverage with one deep safety and a middle helper.',
    beatenBy: 'deep digs, screens and the seam',
    align: { ...ONE_HIGH, WLB: v(21.5, 4.4), MLB: v(27, 4.6), SLB: v(33.6, 4.2), CB1: v(5.4, 4), CB2: v(47.9, 4), SS: v(14.4, 5) },
    jobs: { ...RUSH_FOUR, WLB: man('RB'), SLB: man('TE'), MLB: zone(26.7, 7, 20, 33), CB1: man('X'), CB2: man('Z'), SS: man('H'), FS: zone(26.7, 19, 10, 43, true) },
  },
  cover2: {
    id: 'cover2', name: 'Cover 2 Zone', family: 'zone', shell: 'two-high',
    summary: 'Two deep safeties and five defenders underneath.',
    beatenBy: 'the seams, behind the linebackers',
    align: TWO_HIGH,
    jobs: {
      ...RUSH_FOUR,
      CB1: zone(7, 5, 0, 12), CB2: zone(46.3, 5, 41, 53.4),
      WLB: zone(17, 7, 12, 21.5), MLB: zone(26.7, 8, 21.5, 32), SLB: zone(36, 7, 32, 41),
      FS: zone(13, 17, 0, 26.7, true), SS: zone(40.3, 17, 26.7, 53.4, true),
    },
  },
  tampa2: {
    id: 'tampa2', name: 'Tampa 2', family: 'zone', shell: 'two-high',
    summary: 'Cover 2, with the middle linebacker running deep down the middle.',
    beatenBy: 'crossers and runs into the space he leaves',
    align: { ...TWO_HIGH, MLB: v(26.7, 5.6) },
    jobs: {
      ...RUSH_FOUR,
      CB1: zone(7, 5, 0, 12), CB2: zone(46.3, 5, 41, 53.4),
      WLB: zone(18, 7, 12, 25), MLB: zone(26.7, 15, 19, 34.5, true), SLB: zone(35, 7, 28, 41),
      FS: zone(12, 17, 0, 21, true), SS: zone(41.3, 17, 32.5, 53.4, true),
    },
  },
  twoMan: {
    id: 'twoMan', name: '2-Man Under', family: 'man', shell: 'two-high',
    summary: 'Man coverage underneath, with two safeties deep.',
    beatenBy: 'runs, and the slot receiver on a linebacker',
    align: { ...TWO_HIGH, WLB: v(21.5, 4.6), MLB: v(15.6, 4.6), SLB: v(33.6, 4.2), CB1: v(5.4, 3.4), CB2: v(47.9, 3.4) },
    jobs: { ...RUSH_FOUR, WLB: man('RB'), MLB: man('H'), SLB: man('TE'), CB1: man('X'), CB2: man('Z'), FS: zone(13, 17, 0, 26.7, true), SS: zone(40.3, 17, 26.7, 53.4, true) },
  },
  cover3: {
    id: 'cover3', name: 'Cover 3 Zone', family: 'zone', shell: 'one-high',
    summary: 'Three deep defenders and soft corners.',
    beatenBy: 'quick throws under the cushion, and the seams',
    align: { ...ONE_HIGH, CB1: v(5.5, 7.5), CB2: v(47.8, 7.5) },
    jobs: {
      ...RUSH_FOUR,
      CB1: zone(8, 16, 0, 16, true), FS: zone(26.7, 18, 16, 37, true), CB2: zone(45, 16, 37, 53.4, true),
      SS: zone(11, 7, 2, 17), WLB: zone(20.5, 8, 16, 26), MLB: zone(32, 8, 26, 38), SLB: zone(43, 6.5, 38, 53.4),
    },
  },
  fireZone: {
    id: 'fireZone', name: 'Zone Blitz', family: 'blitz', shell: 'one-high',
    summary: 'Two linebackers rush, an end drops out, and three play deep.',
    beatenBy: 'quick throws to the side the linebackers left',
    align: { ...ONE_HIGH, MLB: v(28, 3.4), SLB: v(34.6, 2.4) },
    jobs: {
      DE1: zone(19, 5, 14, 24), DT1: rush, DT2: rush, DE2: rush, MLB: rush, SLB: rush,
      CB1: zone(8, 16, 0, 16, true), FS: zone(26.7, 18, 16, 37, true), CB2: zone(45, 16, 37, 53.4, true),
      SS: zone(10, 7, 0, 16), WLB: zone(30, 7, 23, 42),
    },
  },
  quarters: {
    id: 'quarters', name: 'Quarters (Cover 4)', family: 'zone', shell: 'two-high',
    summary: 'Four deep defenders and three underneath.',
    beatenBy: 'quick throws to the outside, and runs',
    align: { ...TWO_HIGH, CB1: v(5.5, 7), CB2: v(47.8, 7), FS: v(18, 11.5), SS: v(35.5, 11.5) },
    jobs: {
      ...RUSH_FOUR,
      CB1: zone(7, 15, 0, 13, true), FS: zone(19.5, 14, 13, 26.7, true), SS: zone(34, 14, 26.7, 40, true), CB2: zone(46.3, 15, 40, 53.4, true),
      WLB: zone(14, 6.5, 4, 20.5), MLB: zone(26.7, 8, 20.5, 33), SLB: zone(39, 6.5, 33, 49),
    },
  },
  cover6: {
    id: 'cover6', name: 'Cover 6', family: 'zone', shell: 'two-high',
    summary: 'Quarters on the left, Cover 2 on the right.',
    beatenBy: 'the left flat, and the right seam',
    align: { ...TWO_HIGH, CB1: v(5.5, 7), FS: v(17, 12) },
    jobs: {
      ...RUSH_FOUR,
      CB1: zone(7, 15, 0, 13, true), FS: zone(19.5, 15, 13, 26.7, true), SS: zone(40.3, 17, 26.7, 53.4, true),
      CB2: zone(46.3, 5, 41, 53.4), WLB: zone(14, 6.5, 4, 20.5), MLB: zone(26, 8, 20.5, 32), SLB: zone(36, 7, 32, 41),
    },
  },
  prevent: {
    id: 'prevent', name: 'Prevent', family: 'zone', shell: 'prevent',
    summary: 'Three rushers and everyone else deep.',
    beatenBy: 'runs and short throws into open grass',
    align: { ...FRONT, WLB: v(15, 9), MLB: v(26.7, 8), SLB: v(38, 9), CB1: v(5.5, 10), CB2: v(47.8, 10), FS: v(19, 19), SS: v(34.5, 19) },
    jobs: {
      DE1: rush, DT1: rush, DE2: rush, DT2: zone(27.5, 4, 22, 33),
      WLB: zone(13, 12, 4, 20), MLB: zone(26.7, 12.5, 20, 33), SLB: zone(40, 12, 33, 49),
      CB1: zone(7, 20, 0, 13, true), FS: zone(20, 24, 13, 26.7, true), SS: zone(33.3, 24, 26.7, 40, true), CB2: zone(46.3, 20, 40, 53.4, true),
    },
  },
};

export const COVERAGE_IDS = Object.keys(COVERAGES) as CoverageId[];
