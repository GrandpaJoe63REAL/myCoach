import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { FIELD_WIDTH } from '../game/constants';
import { addStroke, type Drawing } from '../game/customPlay';
import { DEFENSE_IDS, DEFENSE_LABEL } from '../game/defense';
import { clamp, dist } from '../game/geometry';
import { other, yardsToGoal, type Spot, type Team } from '../game/gameState';
import { FORMATION, OFFENSE_IDS, SKILL_IDS } from '../game/playbook';
import type { PlayerId, SkillId, Vec } from '../game/types';
import { Arrowheads, pathD, U } from './diagram';

const BEHIND = 10;
const AHEAD = 26;
const FOLLOW_FROM = 16;
const GRAB_RADIUS = 2;

interface Props {
  spot: Spot;
  players: Partial<Record<PlayerId, Vec>>;
  ball: Vec;
  drawing?: Drawing;
  onDraw?: (d: Drawing) => void;
  children?: ReactNode;
  label: string;
}

export function FieldView({ spot, players, ball, drawing, onDraw, children, label }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [stroke, setStroke] = useState<{ id: SkillId; points: Vec[] } | null>(null);
  const [selected, setSelected] = useState<SkillId | null>(null);
  const toGoal = yardsToGoal(spot);

  // The camera moves up with the ball on long plays.
  const camera = clamp(ball.y - FOLLOW_FROM, 0, Math.max(0, toGoal + 11 - AHEAD));
  const top = AHEAD + camera;

  const locate = (e: PointerEvent): Vec => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return { x: p.x / U, y: -p.y / U };
  };

  const down = (e: PointerEvent) => {
    if (!drawing || !onDraw) return;
    const at = locate(e);
    const [id] = [...SKILL_IDS].sort((a, b) => dist(FORMATION[a], at) - dist(FORMATION[b], at));
    if (dist(FORMATION[id], at) <= GRAB_RADIUS) {
      svg.current!.setPointerCapture(e.pointerId);
      setStroke({ id, points: [{ ...FORMATION[id] }] });
    } else if (selected) {
      // Click-to-place: add a straight segment to the selected player's route.
      const path = drawing.paths[selected] ?? [{ ...FORMATION[selected] }];
      onDraw(addStroke(drawing, selected, [...path, at], toGoal));
    }
  };
  const move = (e: PointerEvent) => {
    if (!stroke) return;
    const at = locate(e);
    if (dist(at, stroke.points[stroke.points.length - 1]) > 0.35) setStroke({ ...stroke, points: [...stroke.points, at] });
  };
  const up = () => {
    if (!stroke || !drawing || !onDraw) return;
    const end = stroke.points[stroke.points.length - 1];
    if (stroke.points.length > 2 && dist(end, stroke.points[0]) > 1) {
      onDraw(addStroke(drawing, stroke.id, stroke.points, toGoal));
      setSelected(stroke.id);
    } else if (selected === 'QB' && stroke.id !== 'QB') {
      onDraw(addStroke(drawing, 'QB', [FORMATION.QB, FORMATION[stroke.id]], toGoal));
      setSelected(stroke.id);
    } else {
      setSelected(selected === stroke.id ? null : stroke.id);
    }
    setStroke(null);
  };

  const active = drawing ? stroke?.id ?? selected : null;
  return (
    <svg
      ref={svg} className={drawing ? 'field drawing' : 'field'} role="img" aria-label={label}
      viewBox={`0 ${-top * U} ${FIELD_WIDTH * U} ${(AHEAD + BEHIND) * U}`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setStroke(null)}
    >
      <Arrowheads />
      <Markings spot={spot} from={-BEHIND - 1} to={top + 1} />
      {children}
      {stroke && stroke.points.length > 1 && <path className="stroke" d={pathD(stroke.points)} />}
      {DEFENSE_IDS.map((id) => players[id] && (
        <g key={id} className={`token defense ${other(spot.possession)}`} transform={`translate(${players[id]!.x * U} ${-players[id]!.y * U})`}>
          <rect x="-8" y="-8" width="16" height="16" rx="3" />
          <text y="3.6">{DEFENSE_LABEL[id]}</text>
        </g>
      ))}
      {OFFENSE_IDS.map((id) => players[id] && (
        <g
          key={id} className={`token offense ${spot.possession}${active === id ? ' active' : ''}${drawing && id in SKILL ? ' can-draw' : ''}`}
          transform={`translate(${players[id]!.x * U} ${-players[id]!.y * U})`}
        >
          <circle r={id in SKILL ? 9 : 7.6} />
          <text y="3.6">{id in SKILL ? id : ''}</text>
        </g>
      ))}
      <ellipse className="ball" cx={ball.x * U + (ball.y < -3 ? 7 : 5)} cy={-ball.y * U - 5} rx="3" ry="4.6" />
    </svg>
  );
}

const SKILL = Object.fromEntries(SKILL_IDS.map((id) => [id, true]));

/** Yard lines, numbers, end zones, the line of scrimmage and the first-down line. */
function Markings({ spot, from, to }: { spot: Spot; from: number; to: number }) {
  const w = FIELD_WIDTH * U;
  const y = (yard: number) => -(yard - spot.ballOn) * U;
  const first = Math.max(0, Math.ceil(spot.ballOn + from));
  const last = Math.min(100, Math.floor(spot.ballOn + to));
  const yards = Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);
  const zone = (at: number, owner: Team) => (
    <g>
      <rect className={`endzone ${owner}`} x="0" y={y(at + 10)} width={w} height={10 * U} />
      <text className="endzone-name" x={w / 2} y={y(at + 5) + 14}>{owner === 'you' ? 'YOU' : 'AI'}</text>
    </g>
  );
  const goal = spot.toGo >= yardsToGoal(spot);
  return (
    <g>
      <rect className="grass" x="0" y={y(100)} width={w} height={100 * U} />
      {yards.filter((n) => n % 10 < 5 && n % 5 === 0 && n < 100).map((n) => (
        <rect key={n} className="band" x="0" y={y(n + 5)} width={w} height={5 * U} />
      ))}
      {zone(-10, spot.possession)}
      {zone(100, other(spot.possession))}
      {yards.map((n) => (n % 5 === 0
        ? <line key={n} className={n % 100 === 0 ? 'goal-line' : 'yard-line'} x1="0" x2={w} y1={y(n)} y2={y(n)} />
        : [2, 235.8, 293.5, w - 8].map((x) => <line key={`${n}-${x}`} className="hash" x1={x} x2={x + 6} y1={y(n)} y2={y(n)} />)))}
      {yards.filter((n) => n % 10 === 0 && n % 100 !== 0).map((n) => {
        const text = n > 50 ? 100 - n : n;
        return [95, w - 95].map((x) => <text key={`${n}-${x}`} className="yard-number" x={x} y={y(n) + 8}>{text}</text>);
      })}
      <line className="scrimmage" x1="0" x2={w} y1="0" y2="0" />
      {!goal && <line className="first-down" x1="0" x2={w} y1={-spot.toGo * U} y2={-spot.toGo * U} />}
      {!goal && <text className="first-down-tag" x={3} y={-spot.toGo * U - 4}>1st down</text>}
    </g>
  );
}
