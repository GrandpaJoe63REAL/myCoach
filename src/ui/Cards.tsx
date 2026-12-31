import { makeCall } from '../game/alignment';
import { COVERAGE_IDS, COVERAGES, DEFENSE_IDS } from '../game/defense';
import { BASE_FORMATION, OFFENSE_IDS } from '../game/formations';
import { playsFor } from '../game/playbook';
import type { CoverageId, Formation, Play } from '../game/types';
import { CoverageLines, PlayLines, U } from './diagram';
import { FormationSelect } from './FormationSelect';

const KIND_TAG = { run: 'Run', quick: 'Quick pass', deep: 'Deep pass', screen: 'Screen' };
const FAMILY_TAG = { man: 'Man', zone: 'Zone', blitz: 'Blitz' };

/** Faint yard lines behind a play diagram, and the line of scrimmage. */
function CardField({ top }: { top: number }) {
  return (
    <>
      {[50, -50, -100, -150, -200, -250].filter((y) => y > top).map((y) => <line key={y} className="card-yard" x1="0" x2="533" y1={y} y2={y} />)}
      <line className="scrimmage" x1="0" x2="533" y1="0" y2="0" />
    </>
  );
}

interface PlaybookProps {
  formation: Formation;
  onFormation: (f: Formation) => void;
  selected?: string;
  onSelect: (p: Play) => void;
  disabled: boolean;
}

export function Playbook({ formation, onFormation, selected, onSelect, disabled }: PlaybookProps) {
  return (
    <>
      <div className="formation">
        <FormationSelect formation={formation} onSelect={onFormation} disabled={disabled} />
        <p>{formation.about}</p>
      </div>
      <div className="cards">
        {playsFor(formation.id).map((play) => (
          <button key={play.id} type="button" className="card" aria-pressed={selected === play.id} disabled={disabled} onClick={() => onSelect(play)}>
            <svg viewBox="0 -200 533 280" aria-hidden="true">
              <CardField top={-200} />
              <PlayLines play={play} />
              {OFFENSE_IDS.map((id) => <circle key={id} className="dot you" cx={formation.spots[id].x * U} cy={-formation.spots[id].y * U} r="9" />)}
            </svg>
            <strong>{play.name}</strong>
            <small>{KIND_TAG[play.kind]}</small>
            <p>{play.tagline}</p>
          </button>
        ))}
      </div>
    </>
  );
}

const DIAGRAMS = COVERAGE_IDS.map((id) => makeCall(id, 100));

export function CoverageBook({ selected, onSelect, disabled }: { selected?: CoverageId; onSelect: (c: CoverageId) => void; disabled: boolean }) {
  return (
    <div className="cards">
      {DIAGRAMS.map((call) => {
        const c = COVERAGES[call.coverage];
        return (
          <button key={c.id} type="button" className="card" aria-pressed={selected === c.id} disabled={disabled} onClick={() => onSelect(c.id)}>
            <svg viewBox="0 -260 533 300" aria-hidden="true">
              <CardField top={-260} />
              <CoverageLines call={call} against={BASE_FORMATION} maxY={21} />
              {DEFENSE_IDS.map((d) => <rect key={d} className="dot you" x={call.look[d].x * U - 8} y={-call.look[d].y * U - 8} width="16" height="16" rx="3" />)}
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
