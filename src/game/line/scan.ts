import { DEFENSE_IDS } from '../defense';
import { BALL_X, isBack, isInside, isSkill, LINE_IDS, lineEdges, RECEIVER_IDS } from '../formations';
import type { DefenseId, Formation, OffenseId, Vec } from '../types';
import { Front, PlayDirection, type LineRead, type LineRole, type LineSlot, type Technique } from './types';

/** Closer than this to the line of scrimmage is a lineman in his stance. */
const DOWN_DEPTH = 1.35;
/** Up to here he is still on the line, standing up on the edge. */
const LINE_DEPTH = 2.5;
const BACKER_DEPTH = 6.6;
/** How far from a blocker's nose a defender still counts as on him. */
const HEAD_UP = 0.35;
const FRAME = 0.6;
const SHADE_GAP = 1.3;
const REACH_PAST_END = 3.6;

/** Tight ends and wings: close to the line, and not in the backfield. */
export const isAttached = (f: Formation, id: OffenseId) => isSkill(id) && id !== 'QB' && isInside(f, id) && !isBack(f, id);

/** Reads the defense from where it stands. It never sees the coverage or who is going to rush. */
export function scanFront(f: Formation, look: Record<DefenseId, Vec>, direction: PlayDirection, blockers: OffenseId[]): LineRead {
  const side = direction === PlayDirection.Right ? 1 : -1;
  const slots: LineSlot[] = blockers
    .filter((id) => !isSkill(id) || isAttached(f, id))
    .map((id) => ({ id, role: roleOf(f, id, side), x: f.spots[id].x, covered: null }))
    .sort((a, b) => a.x - b.x);

  const { left, right } = lineEdges(f);
  const near = (id: DefenseId) => look[id].x > left - REACH_PAST_END - 2 && look[id].x < right + REACH_PAST_END + 2;
  const byX = (a: DefenseId, b: DefenseId) => look[a].x - look[b].x;
  const down = DEFENSE_IDS.filter((id) => look[id].y <= LINE_DEPTH && near(id)).sort(byX);
  const backers = DEFENSE_IDS.filter((id) => !down.includes(id) && look[id].y <= BACKER_DEPTH && near(id)).sort(byX);

  // Covered: a defender on his frame, or shaded into the gap on the play side of him.
  for (const d of down) {
    const over = slots
      .filter((s) => !s.covered && onFrame((look[d].x - s.x) * side))
      .sort((a, b) => Math.abs(look[d].x - a.x) - Math.abs(look[d].x - b.x))[0];
    if (over) over.covered = d;
  }

  const [first = null, last = null] = [down[0], down[down.length - 1]];
  return {
    direction, side, front: frontOf(down.filter((id) => look[id].y <= DOWN_DEPTH).length), slots, down, backers,
    techniques: Object.fromEntries(down.map((d) => [d, techniqueOf(f, look[d].x)])),
    edge: side > 0 ? { playside: last, backside: first } : { playside: first, backside: last },
  };
}

const onFrame = (offset: number) => offset >= -FRAME && offset <= SHADE_GAP;
const frontOf = (count: number) => (count <= 3 ? Front.Odd : count === 4 ? Front.Even : Front.Bear);

function roleOf(f: Formation, id: OffenseId, side: number): LineRole {
  if (!isSkill(id)) return id;
  if (isBack(f, id)) return 'FB';
  if (!isInside(f, id)) return 'WR';
  return (f.spots[id].x - BALL_X) * side > 0 ? 'TE_Playside' : 'TE_Backside';
}
export const roleFor = roleOf;

/** Names an alignment the way coaches do, from the nearest blocker and which shoulder he is on. */
export function techniqueOf(f: Formation, x: number): Technique {
  const people: OffenseId[] = [...LINE_IDS, ...RECEIVER_IDS.filter((id) => isAttached(f, id))];
  const [near] = people.sort((a, b) => Math.abs(f.spots[a].x - x) - Math.abs(f.spots[b].x - x));
  const at = f.spots[near].x;
  const outside = (x - at) * (at < BALL_X ? -1 : 1);
  const headUp = Math.abs(x - at) <= HEAD_UP;
  if (near === 'C') return headUp ? '0' : '1';
  if (near === 'LG' || near === 'RG') return headUp ? '2' : outside < 0 ? '2i' : '3';
  if (near === 'LT' || near === 'RT') return headUp ? '4' : outside < 0 ? '4i' : outside > 1.6 ? '9' : '5';
  return headUp ? '6' : outside < 0 ? '7' : '9';
}
