import { COVERAGE_IDS, COVERAGES, DEFENSE_IDS } from '../game/defense';
import { FORMATION, OFFENSE_IDS, PLAYBOOK } from '../game/playbook';
import type { CoverageId, Play } from '../game/types';
import { CoverageLines, PlayLines, U } from './diagram';

const KIND_TAG = { run: 'Run', quick: 'Quick pass', deep: 'Deep pass', screen: 'Screen' };
const FAMILY_TAG = { man: 'Man', zone: 'Zone', blitz: 'Blitz' };

export function Playbook({ selected, onSelect, disabled }: { selected?: string; onSelect: (p: Play) => void; disabled: boolean }) {
  return (
    <div className="cards">
      {PLAYBOOK.map((play) => (
        <button key={play.id} type="button" className="card" aria-pressed={selected === play.id} disabled={disabled} onClick={() => onSelect(play)}>
          <svg viewBox="0 -200 533 280" aria-hidden="true">
            <line className="scrimmage" x1="0" x2="533" y1="0" y2="0" />
            <PlayLines play={play} />
            {OFFENSE_IDS.map((id) => <circle key={id} className="dot you" cx={FORMATION[id].x * U} cy={-FORMATION[id].y * U} r="9" />)}
          </svg>
          <strong>{play.name}</strong>
          <small>{KIND_TAG[play.kind]}</small>
          <p>{play.tagline}</p>
        </button>
      ))}
    </div>
  );
}

export function CoverageBook({ selected, onSelect, disabled }: { selected?: CoverageId; onSelect: (c: CoverageId) => void; disabled: boolean }) {
  return (
    <div className="cards">
      {COVERAGE_IDS.map((id) => {
        const c = COVERAGES[id];
        return (
          <button key={id} type="button" className="card" aria-pressed={selected === id} disabled={disabled} onClick={() => onSelect(id)}>
            <svg viewBox="0 -260 533 300" aria-hidden="true">
              <line className="scrimmage" x1="0" x2="533" y1="0" y2="0" />
              <CoverageLines coverage={id} look={c.align} maxY={21} />
              {DEFENSE_IDS.map((d) => <rect key={d} className="dot you" x={c.align[d].x * U - 8} y={-c.align[d].y * U - 8} width="16" height="16" rx="3" />)}
            </svg>
            <strong>{c.name}</strong>
            <small>{FAMILY_TAG[c.family]}</small>
            <p>{c.summary} Weak to {c.beatenBy}.</p>
          </button>
        );
      })}
    </div>
  );
}
