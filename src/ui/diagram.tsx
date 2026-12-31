import { COVERAGES, DEFENSE_IDS } from '../game/defense';
import { FORMATION, OFFENSE_IDS, SKILL_IDS } from '../game/playbook';
import type { CoverageId, DefenseId, Play, Vec } from '../game/types';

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

/** Routes as arrows, blocks as short bars, and the handoff as a dashed line. */
export function PlayLines({ play, faded }: { play: Play; faded?: boolean }) {
  const carrier = play.carrier;
  return (
    <g className={faded ? 'lines faded' : 'lines'}>
      {OFFENSE_IDS.filter((id) => id !== 'QB' && id !== carrier && !(id in play.routes)).map((id) => {
        const { x, y } = FORMATION[id];
        const top = y + (play.carrier ? 2.1 : 1.5);
        return <path key={id} className="block" d={`${pathD([{ x, y }, { x, y: top }])}${pathD([{ x: x - 0.7, y: top }, { x: x + 0.7, y: top }])}`} />;
      })}
      {carrier && carrier !== 'QB' && (
        <path className="handoff" d={pathD([FORMATION.QB, play.routes[carrier]?.[0] ?? FORMATION[carrier]])} />
      )}
      {SKILL_IDS.filter((id) => play.routes[id]?.length).map((id) => (
        <path
          key={id}
          className={id === carrier ? 'carry' : id === 'QB' ? 'rollout' : 'route'}
          d={pathD([FORMATION[id], ...play.routes[id]!])}
          markerEnd={`url(#tip-${id === carrier ? 'carry' : 'route'})`}
        />
      ))}
    </g>
  );
}

/** Zones as ovals, man coverage as lines to the receiver, rushers as arrows. */
export function CoverageLines({ coverage, look, maxY = 40 }: { coverage: CoverageId; look: Record<DefenseId, Vec>; maxY?: number }) {
  const { jobs } = COVERAGES[coverage];
  return (
    <g className="lines">
      {DEFENSE_IDS.map((id) => {
        const job = jobs[id];
        const from = look[id];
        if (job.type === 'rush') {
          return <path key={id} className="rush" d={pathD([from, { x: from.x + (26.7 - from.x) * 0.3, y: -2.6 }])} markerEnd="url(#tip-man)" />;
        }
        if (job.type === 'man') return <path key={id} className="man" d={pathD([from, FORMATION[job.on]])} />;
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
