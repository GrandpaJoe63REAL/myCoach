import { findFocus, tendencies } from '../game/defenseAI';
import { KIND_NAME } from '../game/explain';
import type { CallRecord, PlayKind } from '../game/types';

const LABEL: Record<PlayKind, string> = { run: 'Run', quick: 'Quick', deep: 'Deep', screen: 'Screen' };

export function TendencyPanel({ calls, yours }: { calls: CallRecord[]; yours: boolean }) {
  const share = tendencies(calls);
  const focus = yours ? findFocus(calls) : null;
  return (
    <section className="tendency">
      <h2>{yours ? 'What the AI knows about you' : 'What the AI has been calling'}</h2>
      {(Object.keys(LABEL) as PlayKind[]).map((kind) => (
        <div key={kind} className={focus === kind ? 'row hot' : 'row'}>
          <span>{LABEL[kind]}</span>
          <div className="bar"><i style={{ width: `${share[kind] * 100}%` }} /></div>
          <span>{Math.round(share[kind] * 100)}%</span>
        </div>
      ))}
      <p>
        {calls.length === 0 && (yours ? 'Nothing yet. It starts tracking with your first snap.' : 'No plays yet.')}
        {calls.length > 0 && yours && (focus
          ? `The AI is now sitting on ${KIND_NAME[focus]}. Change it up.`
          : 'Based on your last 8 calls. Repeat a play type and the AI will counter it.')}
        {calls.length > 0 && !yours && 'Based on its last 8 calls. It tracks your coverages too.'}
      </p>
    </section>
  );
}
