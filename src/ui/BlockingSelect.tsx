import { SCHEME_ABOUT, SCHEME_NAME, schemesFor } from '../game/line';
import type { SchemeFamily } from '../game/line/types';
import type { Play } from '../game/types';

interface Props {
  play: Play;
  /** The blocking the play comes with. */
  own: SchemeFamily;
  /** What you called, or null to use the play's own. */
  called: SchemeFamily | null;
  onCall: (scheme: SchemeFamily | null) => void;
}

/** Lets you call the blocking yourself. */
export function BlockingSelect({ play, own, called, onCall }: Props) {
  const schemes = schemesFor(play);
  const value = called && schemes.includes(called) ? called : null;
  return (
    <div className="blocking">
      <label className="pick">
        <span>Blocking</span>
        <select value={value ?? ''} disabled={schemes.length < 2} onChange={(e) => onCall((e.target.value || null) as SchemeFamily | null)}>
          <option value="">{SCHEME_NAME[own]} (from the play)</option>
          {schemes.filter((s) => s !== own).map((s) => <option key={s} value={s}>{SCHEME_NAME[s]}</option>)}
        </select>
      </label>
      <p>{SCHEME_ABOUT[value ?? own]}</p>
    </div>
  );
}
