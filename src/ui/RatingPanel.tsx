import { COVERAGE_IDS, COVERAGES } from '../game/defense';
import { PLAYBOOK_AVERAGE, SITUATIONS, SNAPS, type PlayRating, type SituationId } from '../game/rating';
import type { CoverageId } from '../game/types';

export const percent = (n: number) => `${Math.round(n * 100)}%`;

/** A play has to beat or miss the playbook's average by this much to be called strong or weak. */
const CLEAR = 0.08;
export function verdict(chance: number, situation: SituationId): 'Strong' | 'Average' | 'Weak' {
  const over = chance - PLAYBOOK_AVERAGE[situation];
  return over >= CLEAR ? 'Strong' : over <= -CLEAR ? 'Weak' : 'Average';
}

interface Props {
  rating: PlayRating | null;
  progress: number;
  /** Why there is nothing to rate yet. */
  problem: string | null;
  situation: SituationId;
  onSituation: (s: SituationId) => void;
  coverage: CoverageId | null;
  onCoverage: (c: CoverageId | null) => void;
}

/** How likely the play is to work, against everything and against each coverage. */
export function RatingPanel({ rating, progress, problem, situation, onSituation, coverage, onCoverage }: Props) {
  const { need } = SITUATIONS.find((s) => s.id === situation)!;
  const overall = rating?.overall[situation];
  return (
    <section className="rating" aria-label="Play rating">
      <header>
        <h2>Play rating</h2>
        <div className="tabs" role="group" aria-label="Situation">
          {SITUATIONS.map((s) => <button key={s.id} type="button" aria-pressed={s.id === situation} onClick={() => onSituation(s.id)}>{s.name}</button>)}
        </div>
      </header>
      {!rating || overall === undefined ? (
        <div className="rating-wait">
          <p>{problem ?? 'Running practice snaps…'}</p>
          {!problem && <div className="bar"><i style={{ width: percent(progress) }} /></div>}
        </div>
      ) : (
        <>
          <div className="overall">
            <strong className={verdict(overall, situation).toLowerCase()}>{percent(overall)}</strong>
            <p>
              <b>{verdict(overall, situation)}.</b> Chance to gain {need} yards or more. The playbook averages {percent(PLAYBOOK_AVERAGE[situation])}.
              <br />If you keep calling plays like it: <b>{percent(rating.expected[situation])}</b>
            </p>
          </div>
          <ul>
            {COVERAGE_IDS.map((id) => {
              const { chances, yards, picked } = rating.coverages[id];
              return (
                <li key={id}>
                  <button type="button" aria-pressed={coverage === id} onClick={() => onCoverage(coverage === id ? null : id)}>
                    <span>{COVERAGES[id].name}</span>
                    <b>{percent(chances[situation])}</b>
                    <span className="bar"><i className={verdict(chances[situation], situation).toLowerCase()} style={{ width: percent(chances[situation]) }} /></span>
                    <small>{yards.toFixed(1)} yds a play{picked >= 0.03 ? `, ${percent(picked)} picked off` : ''}</small>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="fine">From {SNAPS} practice snaps against each coverage. Pick one to see it on the field.</p>
        </>
      )}
    </section>
  );
}
