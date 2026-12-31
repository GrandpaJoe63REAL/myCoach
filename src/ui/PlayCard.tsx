import type { ReactNode } from 'react';
import { OFFENSE_IDS } from '../game/formations';
import type { Play } from '../game/types';
import { PlayLines, U } from './diagram';

export const KIND_TAG = { run: 'Run', quick: 'Quick pass', deep: 'Deep pass', screen: 'Screen' };

/** Faint yard lines behind a play diagram, and the line of scrimmage. */
export function CardField({ top }: { top: number }) {
  return (
    <>
      {[50, -50, -100, -150, -200, -250].filter((y) => y > top).map((y) => <line key={y} className="card-yard" x1="0" x2="533" y1={y} y2={y} />)}
      <line className="scrimmage" x1="0" x2="533" y1="0" y2="0" />
    </>
  );
}

interface Props {
  play: Play;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children?: ReactNode;
}

/** A play as a small diagram you can pick. */
export function PlayCard({ play, selected, disabled, onSelect, children }: Props) {
  const { spots } = play.formation;
  return (
    <button type="button" className="card" aria-pressed={selected} disabled={disabled} onClick={onSelect}>
      <svg viewBox="0 -200 533 280" aria-hidden="true">
        <CardField top={-200} />
        <PlayLines play={play} />
        {OFFENSE_IDS.map((id) => <circle key={id} className="dot you" cx={spots[id].x * U} cy={-spots[id].y * U} r="9" />)}
      </svg>
      <strong>{play.name}</strong>
      <small>{KIND_TAG[play.kind]}</small>
      {children}
    </button>
  );
}
