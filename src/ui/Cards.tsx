import { makeCall } from '../game/alignment';
import { COVERAGE_IDS, COVERAGES, DEFENSE_IDS } from '../game/defense';
import { BASE_FORMATION } from '../game/formations';
import { playsFor } from '../game/playbook';
import type { CoverageId, Formation, Play } from '../game/types';
import { CoverageLines, U } from './diagram';
import { FormationSelect } from './FormationSelect';
import { CardField, PlayCard } from './PlayCard';
import { playFrom, type SavedPlay } from './storage';

const FAMILY_TAG = { man: 'Man', zone: 'Zone', blitz: 'Blitz' };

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
          <PlayCard key={play.id} play={play} selected={selected === play.id} disabled={disabled} onSelect={() => onSelect(play)}>
            <p>{play.tagline}</p>
          </PlayCard>
        ))}
      </div>
    </>
  );
}

interface SavedPlaysProps {
  plays: SavedPlay[];
  selected?: string;
  onSelect: (p: Play) => void;
  disabled: boolean;
}

/** The plays you saved, ready to call. */
export function SavedPlays({ plays, selected, onSelect, disabled }: SavedPlaysProps) {
  if (plays.length === 0) {
    return <p className="empty">You have no saved plays yet. Save one from Draw play, or make a whole set in the playbook creator on the main menu.</p>;
  }
  return (
    <div className="cards">
      {plays.map((saved) => {
        const play = playFrom(saved);
        return <PlayCard key={saved.id} play={play} selected={selected === play.id} disabled={disabled} onSelect={() => onSelect(play)}><p>{play.formation.name}</p></PlayCard>;
      })}
    </div>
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
