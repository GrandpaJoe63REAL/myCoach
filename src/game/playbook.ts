import { FIELD_WIDTH } from './constants';
import { clamp } from './geometry';
import { BALL_X, formation } from './formations';
import { SchemeFamily } from './line/types';
import { playbookReads } from './playbookReads';
import type { Family, Formation, Play, PlayKind, SkillId, Vec } from './types';

const p = (x: number, y: number): Vec => ({ x, y });

/** Routes as yards toward the middle of the field (or away from it, if negative), and yards past the line. */
const ROUTES = {
  slant: [[0, 2.8], [10.5, 7.5], [17, 9.8]],
  hitch: [[0, 5.4], [0.6, 4.4]],
  curl: [[0, 9.5], [1.6, 7.6]],
  comeback: [[0, 14], [-2, 11.5]],
  out: [[0, 6.5], [-8, 7]],
  flat: [[-1.7, 1.5], [-12, 3]],
  dig: [[0, 13.5], [20, 14.5]],
  post: [[0, 13.5], [18, 34]],
  corner: [[0, 10.5], [-11, 23]],
  go: [[0, 34]],
  seam: [[-1, 4], [-2.5, 12], [-2.5, 32]],
  // Two crossers run at different depths, so they don't collide.
  under: [[3, 3.2], [9, 4.4], [24, 4.9]],
  over: [[4, 3.4], [14, 5.4], [29, 6]],
  'deep over': [[2, 5], [8, 12], [26, 15]],
  // For backs.
  swing: [[-4, -4.4], [-11, -1.5], [-14, 2.5]],
  angle: [[-3.5, 1.2], [2, 5], [7, 9]],
  wheel: [[-7, -1.5], [-11, 3], [-12, 28]],
} satisfies Record<string, [number, number][]>;
type RouteName = keyof typeof ROUTES;

function route(from: Vec, name: RouteName): Vec[] {
  const inward = from.x < BALL_X ? 1 : -1;
  return ROUTES[name].map(([x, y]) => p(clamp(from.x + inward * x, 1.5, FIELD_WIDTH - 1.5), y));
}

type Routes = Partial<Record<SkillId, RouteName | Vec[]>>;
type Extra = Partial<Pick<Play, 'carrier' | 'playAction' | 'scheme'>>;

/** Makes a play builder for one formation. */
function book(formationId: string) {
  const f: Formation = formation(formationId);
  return (family: Family, name: string, kind: PlayKind, tagline: string, routes: Routes, extra: Extra = {}): Play => {
    const id = `${f.id}:${name.toLowerCase().replace(/\W+/g, '-')}`;
    return {
      id, formation: f, family, name, kind, tagline, ...playbookReads(id), ...extra,
      routes: Object.fromEntries(Object.entries(routes).map(([who, r]) => [who, typeof r === 'string' ? route(f.spots[who as SkillId], r) : r])),
    };
  };
}

const INSIDE = [p(25.8, -2.6), p(25.8, 1), p(26.4, 9)];
const POWER = [p(28.4, -3.6), p(29.6, -0.4), p(30, 9)];
const SWEEP = [p(30.5, -5.4), p(33.4, -1.6), p(34, 1), p(35, 9)];
const DIVE = [p(27.6, -1), p(27.6, 9)];
/** Starts the wrong way, then comes back behind the pullers. */
const COUNTER = [p(23, -5), p(26.6, -3.7), p(30.2, -0.6), p(30.8, 9)];
const PISTOL_COUNTER = [p(25.2, -6), p(27.6, -3.8), p(30.2, -0.6), p(30.8, 9)];
const TRACK = [p(24.6, -5), p(20.2, -2.4), p(19.4, 0.5), p(19.6, 9)];
const DOWNHILL = [p(26.6, -3), p(26.2, 0), p(26.4, 9)];
const SNEAK = [p(26, 0.4), p(25.8, 8)];
const RB = { carrier: 'RB' } as const;
const QB = { carrier: 'QB' } as const;
const FAKE = { playAction: true } as const;
const by = (scheme: SchemeFamily) => ({ carrier: 'RB', scheme }) as const;

const doubles = book('gun-doubles');
const trips = book('gun-trips');
const bunch = book('gun-bunch');
const pistol = book('pistol');
const single = book('singleback');
const ace = book('ace');
const iForm = book('i-form');
const split = book('split-backs');
const heavy = book('heavy-i');
const goal = book('goal-line');
const four = book('four-wide');
const empty = book('empty');

export const PLAYBOOK: Play[] = [
  doubles('inside-zone', 'Inside Zone', 'run', 'Run it right behind the line. Best against a light box.', { RB: INSIDE }, RB),
  doubles('inside-zone', 'Counter', 'run', 'Fake left, then follow two pulling linemen right.', { RB: COUNTER }, by(SchemeFamily.Counter)),
  doubles('quick-slants', 'Quick Slants', 'quick', 'Ball out fast, underneath soft corners.', {
    X: [p(5, 2.5), p(16, 7.5), p(23, 9.5)],
    H: [p(14, 1.5), p(23, 7.5), p(28, 10)],
    Z: [p(48.3, 2.5), p(37, 7.5), p(31, 9.5)],
    TE: [p(34, 1.5), p(45, 3)],
  }),
  doubles('mesh', 'Mesh', 'quick', 'Two crossers rub off man defenders.', {
    H: [p(18, 3.2), p(28, 5.6), p(47, 7)],
    TE: [p(30, 3.2), p(24, 4.6), p(6, 6)],
    X: [p(5, 11), p(8, 9)],
    Z: [p(48.3, 11), p(45.5, 9)],
    RB: [p(20, -4), p(12, -1), p(9, 2)],
  }),
  doubles('pa-seam', 'Play-Action Seam', 'deep', 'Fake the run, then hit the seams behind the linebackers.', {
    TE: [p(33, 4), p(35, 12), p(35, 32)],
    H: [p(15.5, 4), p(18, 12), p(18, 32)],
    X: [p(5, 14), p(3, 11.5)],
    Z: [p(48.3, 34)],
  }, FAKE),
  doubles('screen', 'RB Screen', 'screen', 'Let the rush come, then throw over it.', {
    RB: [p(22.5, -4.6), p(17, -3.8), p(12, -1.6)],
    X: [p(6, 16)],
    H: [p(15, 14)],
    Z: [p(46, 20)],
  }),
  doubles('deep-post', 'Deep Post', 'deep', 'A shot over the top. Needs time to develop.', {
    X: [p(5.5, 13.5), p(25.5, 34)],
    H: [p(14, 8), p(9, 22)],
    Z: [p(48.3, 13.5), p(28, 14.5)],
    TE: [p(34, 2), p(43, 4)],
  }),

  trips('inside-zone', 'Inside Zone', 'run', 'Run left, away from the crowd.', { RB: INSIDE }, RB),
  trips('quick-slants', 'Trips Slants', 'quick', 'Two slants behind a flat route on the same side.', { X: 'slant', H: 'slant', Z: 'slant', TE: 'flat' }),
  trips('mesh', 'Levels', 'quick', 'Crossers at two depths in front of the linebackers.', { X: 'curl', TE: 'under', H: 'over', Z: 'comeback', RB: 'swing' }),
  trips('deep-post', 'Flood', 'deep', 'Three depths on one sideline, too many for a zone.', { X: 'dig', Z: 'go', H: 'corner', TE: 'flat' }),
  trips('screen', 'Weak Side Screen', 'screen', 'Everyone watches the right. The ball goes left.', {
    RB: [p(22.5, -4.6), p(17, -3.8), p(12, -1.6)], X: [p(6, 16)], H: 'dig', Z: 'go',
  }),

  bunch('inside-zone', 'Inside Zone', 'run', 'Run away from the bunch.', { RB: INSIDE }, RB),
  bunch('quick-slants', 'Spot', 'quick', 'A corner, a hitch and a flat from the same place.', { TE: 'corner', Z: 'hitch', H: 'flat', X: 'slant' }),
  bunch('mesh', 'Bunch Mesh', 'quick', 'Crossers from both sides, with a crowd to run through.', { H: 'under', Z: 'comeback', TE: 'flat', X: 'over' }),
  bunch('deep-post', 'Bunch Post', 'deep', 'A deep post, with a dig under it.', { X: 'dig', TE: 'post', Z: 'go', H: 'flat' }),

  pistol('inside-zone', 'Inside Zone', 'run', 'Straight downhill.', { RB: INSIDE }, RB),
  pistol('inside-zone', 'Outside Zone', 'run', 'Stretch it to the right and turn up the first gap.', { RB: SWEEP }, RB),
  pistol('inside-zone', 'Counter', 'run', 'The guard kicks out the end, and the tackle leads through.', { RB: PISTOL_COUNTER }, by(SchemeFamily.Counter)),
  pistol('quick-slants', 'Slant and Flat', 'quick', 'Slants outside, with the tight end in the flat.', { X: 'slant', H: 'flat', Z: 'slant', TE: 'flat' }),
  pistol('pa-seam', 'Pistol Play-Action', 'deep', 'Fake it to the back, then throw behind the linebackers.', { TE: 'seam', H: 'seam', X: 'comeback', Z: 'post' }, FAKE),

  single('inside-zone', 'Inside Zone', 'run', 'A downhill run with a head start.', { RB: INSIDE }, RB),
  single('inside-zone', 'Track', 'run', 'The line blocks down, and the far tackle pulls around to lead.', { RB: TRACK }, by(SchemeFamily.Track)),
  single('mesh', 'Curls and Flats', 'quick', 'Stretches a zone from the curl to the sideline.', { X: 'curl', H: 'out', Z: 'curl', TE: 'flat' }),
  single('pa-seam', 'Play-Action Crossers', 'deep', 'A hard run fake, then two deep crossers.', { TE: 'deep over', H: 'dig', X: 'comeback', Z: 'go' }, FAKE),
  single('pa-seam', 'Bootleg', 'deep', 'Fake left, then the QB rolls right with three receivers in front of him.', {
    QB: [p(25.5, -4.4), p(31, -6.8), p(38, -6)], H: 'flat', TE: 'deep over', Z: 'comeback', X: 'post',
  }, FAKE),
  single('deep-post', 'Post and Dig', 'deep', 'The post clears out the safety for the dig.', { X: 'post', H: 'hitch', Z: 'dig', TE: 'under' }),

  ace('inside-zone', 'Power', 'run', 'The left guard pulls and leads behind the right side.', { RB: POWER }, by(SchemeFamily.Power)),
  ace('inside-zone', 'Duo', 'run', 'Double teams straight ahead. Nobody pulls.', { RB: DOWNHILL }, by(SchemeFamily.Duo)),
  ace('inside-zone', 'Outside Zone', 'run', 'Stretch it wide behind the tight end.', { RB: SWEEP }, RB),
  ace('quick-slants', 'Stick', 'quick', 'Tight ends sit down in the middle of a zone.', { TE: 'hitch', H: 'hitch', X: 'slant', Z: 'slant' }),
  ace('mesh', 'Tight End Cross', 'quick', 'The tight ends cross under the receivers.', { TE: 'under', H: 'over', X: 'comeback', Z: 'comeback' }),
  ace('pa-seam', 'Twin Seams', 'deep', 'It looks like a run. Then both tight ends go deep.', { TE: 'seam', H: 'seam', X: 'dig', Z: 'go' }, FAKE),

  iForm('inside-zone', 'Lead', 'run', 'The fullback clears the way up the middle.', { RB: POWER }, RB),
  iForm('inside-zone', 'Fullback Dive', 'run', 'Hits the line before anyone can react.', { H: DIVE }, { carrier: 'H', scheme: SchemeFamily.Duo }),
  iForm('inside-zone', 'Toss Sweep', 'run', 'Get to the edge behind the fullback.', { RB: SWEEP }, RB),
  iForm('quick-slants', 'I Slants', 'quick', 'Quick throws against a defense packed inside.', { X: 'slant', Z: 'slant', TE: 'flat' }),
  iForm('pa-seam', 'Play-Action Post', 'deep', 'The best run fake there is, then over the top.', { X: 'post', TE: 'seam', Z: 'comeback' }, FAKE),

  split('inside-zone', 'Split Dive', 'run', 'A quick hit up the middle.', { RB: [p(25.6, -2), p(25.8, 9)] }, RB),
  split('mesh', 'Texas', 'quick', 'The back starts outside, then cuts across the middle.', { RB: 'angle', X: 'comeback', Z: 'curl', TE: 'hitch', H: 'swing' }),
  split('quick-slants', 'Backs Out', 'quick', 'Both backs swing wide under the slants.', { RB: 'swing', H: 'swing', X: 'slant', Z: 'slant' }),
  split('screen', 'Halfback Screen', 'screen', 'Slip the back out behind the rush.', {
    RB: [p(22.5, -5), p(17, -3.8), p(12, -1.6)], X: [p(6, 16)], Z: 'go', TE: 'dig',
  }),
  split('deep-post', 'Wheel', 'deep', 'The back turns up the sideline behind the post.', { RB: 'wheel', X: 'post', Z: 'dig' }),

  heavy('inside-zone', 'Power', 'run', 'More blockers than most teams can bring.', { RB: POWER }, RB),
  heavy('inside-zone', 'Toss Sweep', 'run', 'Around the end behind the fullback.', { RB: SWEEP }, RB),
  heavy('inside-zone', 'QB Sneak', 'run', 'For when you need one yard.', { QB: SNEAK }, QB),
  heavy('quick-slants', 'Lone Slant', 'quick', 'One receiver, one corner, one quick throw.', { X: 'slant', TE: 'hitch', Z: 'flat' }),
  heavy('pa-seam', 'Heavy Play-Action', 'deep', 'Everyone expects a run. Throw it deep.', { X: 'post', TE: 'seam', Z: 'over' }, FAKE),

  goal('inside-zone', 'Goal Line Lead', 'run', 'Follow the fullback.', { RB: POWER }, RB),
  goal('inside-zone', 'QB Sneak', 'run', 'Straight ahead behind the center.', { QB: SNEAK }, QB),
  goal('quick-slants', 'Goal Line Flats', 'quick', 'Tight ends slip out to both corners.', { TE: 'hitch', X: 'flat', Z: 'flat' }),
  goal('pa-seam', 'Goal Line Play-Action', 'deep', 'Fake the plunge, then throw to a tight end.', { TE: 'corner', Z: 'over', X: 'flat' }, FAKE),

  four('inside-zone', 'Draw', 'run', 'Spread them out, then run up the middle.', { RB: INSIDE }, RB),
  four('quick-slants', 'All Slants', 'quick', 'Four slants at once. Find the one with inside room.', { X: 'slant', H: 'slant', Z: 'slant', TE: 'slant' }),
  four('mesh', 'Four Wide Mesh', 'quick', 'Slot receivers cross in the middle.', { H: 'over', TE: 'under', X: 'curl', Z: 'curl', RB: 'swing' }),
  four('deep-post', 'Four Verticals', 'deep', 'Four go deep. Two safeties can’t cover them all.', {
    X: 'go', H: [p(15.5, 4), p(19.5, 12), p(19.5, 32)], TE: [p(38, 4), p(34, 12), p(34, 32)], Z: 'go',
  }),
  four('screen', 'RB Screen', 'screen', 'Send four deep and throw underneath.', {
    RB: [p(22.5, -4.6), p(17, -3.8), p(12, -1.6)], X: [p(6, 16)], H: [p(15, 14)], TE: 'dig', Z: 'go',
  }),

  empty('inside-zone', 'QB Draw', 'run', 'Show pass, then the QB takes off.', { QB: [p(26.7, -5.8), p(25.8, -1), p(25.8, 9)] }, QB),
  empty('quick-slants', 'Empty Slants', 'quick', 'Get rid of it before the rush lands.', { X: 'slant', H: 'slant', RB: 'flat', TE: 'slant', Z: 'hitch' }),
  empty('mesh', 'Empty Mesh', 'quick', 'Crossers, with three more routes around them.', { RB: 'over', TE: 'under', X: 'curl', H: 'corner', Z: 'comeback' }),
  empty('deep-post', 'Five Out', 'deep', 'All five go. There is no extra blocker.', { X: 'go', H: 'post', RB: 'hitch', TE: 'corner', Z: 'dig' }),
];

export const playsFor = (formationId: string): Play[] => PLAYBOOK.filter((play) => play.formation.id === formationId);
