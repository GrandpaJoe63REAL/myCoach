import { FIELD_WIDTH } from '../game/constants';
import { DEFENSE_IDS } from '../game/defense';
import { OFFENSE_IDS, SKILL_IDS } from '../game/formations';
import { dist, mix, moveToward } from '../game/geometry';
import { planFor } from '../game/line';
import type { BlockPlan } from '../game/line/types';
import { alertOf, readsOf } from '../game/progression';
import type { DefenseCall, Formation, Play, Vec } from '../game/types';

/** Drawing helpers shared by the field and the cards. Units are tenths of a yard, with y pointing up. */
export const U = 10;
export const pathD = (points: Vec[]) => points.map((v, i) => `${i ? 'L' : 'M'}${(v.x * U).toFixed(1)} ${(-v.y * U).toFixed(1)}`).join('');

export function Arrowheads() {
  return (
    <defs>
      {['route', 'carry', 'man'].map((id) => (
        <marker key={id} id={`tip-${id}`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.4" markerHeight="4.4" orient="auto-start-reverse">
          <path d="M1 1 L8 5 L1 9" className={`tip ${id}`} />
        </marker>
      ))}
    </defs>
  );
}

/** A line that ends in a bar across it, which is how coaches draw a block. */
function blockD(points: Vec[]): string {
  const end = points[points.length - 1];
  const from = points[points.length - 2];
  const d = dist(from, end) || 1;
  const across = { x: (-(end.y - from.y) / d) * 0.7, y: ((end.x - from.x) / d) * 0.7 };
  return pathD(points) + pathD([{ x: end.x - across.x, y: end.y - across.y }, { x: end.x + across.x, y: end.y + across.y }]);
}

const LONG_BLOCK = 9;

/** One blocker's job against the defense that is showing. A dashed line is the linebacker he climbs to. */
function BlockLine({ plan, from, look }: { plan: BlockPlan; from: Vec; look: DefenseCall['look'] }) {
  const target = plan.target && look[plan.target];
  const path = [from, ...plan.path];
  const last = path[path.length - 1];
  if (!target || dist(last, target) > LONG_BLOCK) {
    if (plan.path.length) return <path className="block" d={blockD(path)} />;
    return <path className="block" d={blockD([from, { x: from.x, y: from.y + 1.5 }])} />;
  }
  const meet = mix(last, target, Math.max(0.3, 1 - 1.05 / dist(last, target)));
  const climb = plan.climbTo && look[plan.climbTo];
  return (
    <>
      <path className="block" d={blockD([...path, meet])} />
      {climb && <path className="block climb" d={pathD([meet, mix(meet, climb, Math.max(0.2, 1 - 1.05 / dist(meet, climb)))])} />}
    </>
  );
}

/** Routes as arrows, blocks as bars, and the handoff as a dashed line. With a defense, blocks go to who they are for. */
export function PlayLines({ play, faded, against }: { play: Play; faded?: boolean; against?: DefenseCall | null }) {
  const carrier = play.carrier;
  const { spots } = play.formation;
  return (
    <g className={faded ? 'lines faded' : 'lines'}>
      {against && planFor(play, against).plans.map((plan) => <BlockLine key={plan.id} plan={plan} from={spots[plan.id]} look={against.look} />)}
      {!against && OFFENSE_IDS.filter((id) => id !== 'QB' && id !== carrier && !(id in play.routes)).map((id) => {
        const { x, y } = spots[id];
        const top = y + (play.carrier ? 2.1 : 1.5);
        return <path key={id} className="block" d={`${pathD([{ x, y }, { x, y: top }])}${pathD([{ x: x - 0.7, y: top }, { x: x + 0.7, y: top }])}`} />;
      })}
      {carrier && carrier !== 'QB' && (
        <path className="handoff" d={pathD([spots.QB, play.routes[carrier]?.[0] ?? spots[carrier]])} />
      )}
      {SKILL_IDS.filter((id) => play.routes[id]?.length).map((id) => (
        <path
          key={id}
          className={id === carrier ? 'carry' : id === 'QB' ? 'rollout' : 'route'}
          d={pathD([spots[id], ...play.routes[id]!])}
          markerEnd={`url(#tip-${id === carrier ? 'carry' : 'route'})`}
        />
      ))}
    </g>
  );
}

/** Deep routes leave the board, so their numbers stop here. */
const BADGE_TOP = 23;
const BADGE_GAP = 1.9;

/** Where a route leaves the board, or a step past its end. */
function badgeSpot(path: Vec[]): Vec {
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1], path[i]];
    if (b.y > BADGE_TOP) return mix(a, b, (BADGE_TOP - a.y) / (b.y - a.y));
  }
  const [from, end] = path.slice(-2);
  return moveToward(end, { x: 2 * end.x - from.x, y: 2 * end.y - from.y }, 1.3);
}

/** The QB's progression: a number at the end of each route, and an A on the alert. */
export function ReadBadges({ play }: { play: Play }) {
  const alert = alertOf(play);
  const order = readsOf(play).filter((id) => id !== alert?.id);
  const placed: Vec[] = [];
  return (
    <g className="read-badges">
      {(alert ? [...order, alert.id] : order).map((id, i) => {
        const at = { ...badgeSpot([play.formation.spots[id], ...play.routes[id]!]) };
        const aside = at.x > FIELD_WIDTH / 2 ? -BADGE_GAP : BADGE_GAP;
        while (placed.some((p) => dist(p, at) < BADGE_GAP - 0.01)) at.x += aside;
        placed.push(at);
        const isAlert = id === alert?.id;
        return (
          <g key={id} className={isAlert ? 'alert' : undefined} transform={`translate(${at.x * U} ${-at.y * U})`}>
            <circle r="8" />
            <text y="3.8">{isAlert ? 'A' : i + 1}</text>
          </g>
        );
      })}
    </g>
  );
}

/** Zones as ovals, man coverage as lines to the receiver, rushers as arrows. */
export function CoverageLines({ call, against, maxY = 40 }: { call: DefenseCall; against: Formation; maxY?: number }) {
  const { jobs, look } = call;
  return (
    <g className="lines">
      {DEFENSE_IDS.map((id) => {
        const job = jobs[id];
        const from = look[id];
        if (job.type === 'rush') {
          return <path key={id} className="rush" d={pathD([from, { x: from.x + (26.7 - from.x) * 0.3, y: -2.6 }])} markerEnd="url(#tip-man)" />;
        }
        if (job.type === 'man') return <path key={id} className="man" d={pathD([from, against.spots[job.on]])} />;
        const width = Math.min(job.x1 - job.x0, job.deep ? 18 : 11);
        return (
          <ellipse
            key={id} className={job.deep ? 'zone deep' : 'zone'}
            cx={job.x * U} cy={-Math.min(job.y, maxY) * U} rx={(width / 2) * U} ry={(job.deep ? 4 : 2.6) * U}
          />
        );
      })}
    </g>
  );
}
