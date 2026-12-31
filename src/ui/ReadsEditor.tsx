import { buildCustomPlay, type Drawing } from '../game/customPlay';
import { labelOf, playerName } from '../game/formations';
import { ALERT_LOOKS, alertOf, LOOK_NAME, moveRead, readsOf, type AlertLook } from '../game/progression';
import type { SkillId } from '../game/types';

interface Props {
  drawing: Drawing;
  onChange: (d: Drawing) => void;
  disabled?: boolean;
}

/** Sets the order the QB looks at his receivers, and the alert he checks first. */
export function ReadsEditor({ drawing, onChange, disabled }: Props) {
  const { formation } = drawing;
  const play = buildCustomPlay(drawing);
  const reads = readsOf(play);
  if (reads.length === 0) return null;
  const alert = alertOf(play);
  const inOrder = reads.filter((id) => id !== alert?.id);
  // An alert who loses his job goes back to the end of the line.
  const setOrder = (order: SkillId[]) => onChange({ ...drawing, reads: alert ? [...order, alert.id] : order });
  const label = (id: SkillId) => labelOf(formation, id);

  return (
    <section className="reads" aria-label="Quarterback reads">
      <h3>QB progression</h3>
      <p>He looks at 1 first, and moves on if that receiver is covered.</p>
      <ol>
        {inOrder.map((id, i) => (
          <li key={id}>
            <b className="read-number">{i + 1}</b>
            <span><strong>{label(id)}</strong> {playerName(formation, id)}</span>
            <button type="button" aria-label={`Move ${label(id)} earlier`} disabled={disabled || i === 0} onClick={() => setOrder(moveRead(inOrder, id, -1))}>↑</button>
            <button type="button" aria-label={`Move ${label(id)} later`} disabled={disabled || i === inOrder.length - 1} onClick={() => setOrder(moveRead(inOrder, id, 1))}>↓</button>
          </li>
        ))}
      </ol>
      {drawing.reads && <button type="button" disabled={disabled} onClick={() => onChange({ ...drawing, reads: undefined })}>Use the suggested order</button>}
      <h3>Alert</h3>
      <p>One receiver he checks before everyone else, only when the defense shows the right look. A disguise can fool him.</p>
      <div className="alert-pick">
        <select
          aria-label="Alert receiver" value={alert?.id ?? ''} disabled={disabled}
          onChange={(e) => onChange({ ...drawing, alert: e.target.value ? { id: e.target.value as SkillId, look: alert?.look ?? 'none-high' } : undefined })}
        >
          <option value="">No alert</option>
          {[...reads].sort((a, b) => label(a).localeCompare(label(b))).map((id) => <option key={id} value={id}>Throw to {label(id)}</option>)}
        </select>
        {alert && (
          <select aria-label="When the alert is on" value={alert.look} disabled={disabled} onChange={(e) => onChange({ ...drawing, alert: { ...alert, look: e.target.value as AlertLook } })}>
            {ALERT_LOOKS.map((look) => <option key={look} value={look}>if {LOOK_NAME[look]}</option>)}
          </select>
        )}
      </div>
    </section>
  );
}
