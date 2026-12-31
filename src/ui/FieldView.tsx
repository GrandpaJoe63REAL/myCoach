import { useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { FIELD_WIDTH } from '../game/constants';
import { addStroke, setFormation, type Drawing } from '../game/customPlay';
import { defenderLabel } from '../game/alignment';
import { DEFENSE_IDS } from '../game/defense';
import { clamp, dist } from '../game/geometry';
import { other, yardsToGoal, type Spot, type Team } from '../game/gameState';
import { isSkill, labelOf, movePlayer, OFFENSE_IDS, SKILL_IDS } from '../game/formations';
import type { DefenseCall, Formation, OffenseId, PlayerId, SkillId, Vec } from '../game/types';
import { Arrowheads, pathD, U } from './diagram';
import type { DrawTool } from './DrawControls';

const BEHIND = 10;
const AHEAD = 26;
const FOLLOW_FROM = 16;
const GRAB_RADIUS = 2;
/** How much of the sideline shows on each side, in yards. Wide screens show more. */
const SIDELINE = 1.2;

/** The board is drawn this far past the sidelines, to fill wide screens. */
const OUT = 600;

interface Props {
  spot: Spot;
  players: Partial<Record<PlayerId, Vec>>;
  ball: Vec;
  /** Decides what is written on each player. */
  formation: Formation;
  defense: DefenseCall | null;
  drawing?: Drawing;
  tool?: DrawTool;
  onDraw?: (d: Drawing) => void;
  children?: ReactNode;
  label: string;
}

export function FieldView({ spot, players, ball, formation, defense, drawing, tool = 'routes', onDraw, children, label }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const [stroke, setStroke] = useState<{ id: SkillId; points: Vec[] } | null>(null);
  const [selected, setSelected] = useState<SkillId | null>(null);
  const [moving, setMoving] = useState<OffenseId | null>(null);
  const { spots } = formation;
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
    if (tool === 'move') {
      const [id] = OFFENSE_IDS.filter((o) => o !== 'C').sort((a, b) => dist(spots[a], at) - dist(spots[b], at));
      if (dist(spots[id], at) > GRAB_RADIUS) return;
      svg.current!.setPointerCapture(e.pointerId);
      setMoving(id);
      return;
    }
    const [id] = [...SKILL_IDS].sort((a, b) => dist(spots[a], at) - dist(spots[b], at));
    if (dist(spots[id], at) <= GRAB_RADIUS) {
      svg.current!.setPointerCapture(e.pointerId);
      setStroke({ id, points: [{ ...spots[id] }] });
    } else if (selected) {
      // Click-to-place: add a straight segment to the selected player's route.
      const path = drawing.paths[selected] ?? [{ ...spots[selected] }];
      onDraw(addStroke(drawing, selected, [...path, at], toGoal));
    }
  };
  const move = (e: PointerEvent) => {
    if (moving && drawing && onDraw) {
      const next = movePlayer(drawing.formation, moving, locate(e));
      if (next !== drawing.formation) onDraw(setFormation(drawing, next));
      return;
    }
    if (!stroke) return;
    const at = locate(e);
    if (dist(at, stroke.points[stroke.points.length - 1]) > 0.35) setStroke({ ...stroke, points: [...stroke.points, at] });
  };
  const up = () => {
    setMoving(null);
    if (!stroke || !drawing || !onDraw) return;
    const end = stroke.points[stroke.points.length - 1];
    if (stroke.points.length > 2 && dist(end, stroke.points[0]) > 1) {
      onDraw(addStroke(drawing, stroke.id, stroke.points, toGoal));
      setSelected(stroke.id);
    } else if (selected === 'QB' && stroke.id !== 'QB') {
      onDraw(addStroke(drawing, 'QB', [spots.QB, spots[stroke.id]], toGoal));
      setSelected(stroke.id);
    } else {
      setSelected(selected === stroke.id ? null : stroke.id);
    }
    setStroke(null);
  };

  const active = drawing ? (tool === 'move' ? moving : stroke?.id ?? selected) : null;
  return (
    <svg
      ref={svg} className={drawing ? 'field drawing' : 'field'} role="img" aria-label={label}
      viewBox={`${-SIDELINE * U} ${-top * U} ${(FIELD_WIDTH + SIDELINE * 2) * U} ${(AHEAD + BEHIND) * U}`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { setStroke(null); setMoving(null); }}
    >
      <Arrowheads />
      <BoardPaint />
      <Markings spot={spot} from={-BEHIND - 1} to={top + 1} />
      {children}
      {stroke && stroke.points.length > 1 && <path className="stroke" d={pathD(stroke.points)} />}
      {DEFENSE_IDS.map((id) => players[id] && (
        <g key={id} className={`token defense ${other(spot.possession)}`} transform={`translate(${players[id]!.x * U} ${-players[id]!.y * U})`}>
          <ellipse className="shade" cx="1.2" cy="3.4" rx="9.6" ry="8.6" />
          <rect x="-8" y="-8" width="16" height="16" rx="3" />
          <text y="3.6">{defenderLabel(defense, id)}</text>
        </g>
      ))}
      {OFFENSE_IDS.map((id) => players[id] && (
        <g
          key={id} className={`token offense ${spot.possession}${active === id ? ' active' : ''}${drawing && (tool === 'move' ? id !== 'C' : isSkill(id)) ? ' can-draw' : ''}`}
          transform={`translate(${players[id]!.x * U} ${-players[id]!.y * U})`}
        >
          <ellipse className="shade" cx="1.2" cy="3" rx={isSkill(id) ? 10 : 8.6} ry={isSkill(id) ? 10 : 8.6} />
          <circle r={isSkill(id) ? 9 : 7.6} />
          {isSkill(id) && <text y="3.6">{labelOf(formation, id)}</text>}
        </g>
      ))}
      <ellipse className="ball" cx={ball.x * U + (ball.y < -3 ? 7 : 5)} cy={-ball.y * U - 5} rx="3" ry="4.6" />
    </svg>
  );
}

/** Fills for the board: end zone stripes, and light that falls off toward the edges. */
function BoardPaint() {
  return (
    <defs>
      {(['you', 'ai'] as Team[]).map((team) => (
        <pattern key={team} id={`zone-${team}`} width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect className={`endzone ${team}`} width="24" height="24" />
          <rect width="12" height="24" fill="#ffffff0d" />
        </pattern>
      ))}
      <radialGradient id="board-light" cx="0.5" cy="0.55" r="0.75">
        <stop offset="0" stopColor="#dff5e6" stopOpacity="0.13" />
        <stop offset="0.55" stopColor="#dff5e6" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.34" />
      </radialGradient>
      <filter id="chalk" x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="4" result="dust" />
        <feDisplacementMap in="SourceGraphic" in2="dust" scale="1.6" result="rough" />
        <feColorMatrix in="dust" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 -3.2 0 0 2.5" result="gaps" />
        <feComposite in="rough" in2="gaps" operator="in" />
      </filter>
    </defs>
  );
}

/** Yard lines, numbers, end zones, the line of scrimmage and the first-down line. */
function Markings({ spot, from, to }: { spot: Spot; from: number; to: number }) {
  const w = FIELD_WIDTH * U;
  const y = (yard: number) => -(yard - spot.ballOn) * U;
  const first = Math.max(0, Math.ceil(spot.ballOn + from));
  const last = Math.min(100, Math.floor(spot.ballOn + to));
  const yards = Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => first + i);
  const zone = (at: number, owner: Team) => (
    <g>
      <rect fill={`url(#zone-${owner})`} x="0" y={y(at + 10)} width={w} height={10 * U} />
      <text className="endzone-name" x={w / 2} y={y(at + 5) + 14}>{owner === 'you' ? 'YOU' : 'AI'}</text>
    </g>
  );
  const goal = spot.toGo >= yardsToGoal(spot);
  return (
    <g>
      <rect className="apron" x={-OUT} y={y(125)} width={w + OUT * 2} height={150 * U} />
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
      <rect className="sideline" x="-4" y={y(110) - 4} width={w + 8} height={120 * U + 8} />
      <rect className="light" x={-OUT} y={-to * U} width={w + OUT * 2} height={(to - from) * U} />
      <line className="scrimmage" x1="0" x2={w} y1="0" y2="0" />
      {!goal && <line className="first-down" x1="0" x2={w} y1={-spot.toGo * U} y2={-spot.toGo * U} />}
      {!goal && <text className="first-down-tag" x={3} y={-spot.toGo * U - 4}>1st down</text>}
    </g>
  );
}
