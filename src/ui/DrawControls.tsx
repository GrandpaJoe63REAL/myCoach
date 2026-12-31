import { clearRoutes, hasDrawing, mirror, setFormation, setPreset, type Drawing } from '../game/customPlay';
import { changePackage, labelOf, PACKAGE_IDS, packageShort, playerName, ruleProblem, SKILL_IDS } from '../game/formations';
import type { PackageId, SkillId } from '../game/types';
import { FormationSelect } from './FormationSelect';
import { ReadsEditor } from './ReadsEditor';
import { RouteSelect } from './RouteSelect';

export type DrawTool = 'move' | 'routes';

interface Props {
  drawing: Drawing;
  onChange: (d: Drawing) => void;
  tool: DrawTool;
  onTool: (t: DrawTool) => void;
  disabled: boolean;
}

export function DrawControls({ drawing, onChange, tool, onTool, disabled }: Props) {
  const { formation, paths, handoffTo } = drawing;
  const label = (id: SkillId) => labelOf(formation, id);
  const problem = ruleProblem(formation);
  const quarterbackJob = handoffTo ? `Hands off to ${label(handoffTo)}`
    : !paths.QB ? 'Drops back to pass'
    : paths.QB[paths.QB.length - 1].y > 0.5 ? 'Keeps it and runs' : 'Rolls out to pass';
  const receivers = SKILL_IDS.filter((id) => id !== 'QB').map(label);
  return (
    <div className="draw">
      <div className="formation">
        <FormationSelect formation={formation} disabled={disabled} onSelect={(f) => onChange(setFormation(drawing, f))} />
        <label className="pick">
          <span>Package</span>
          <select value={formation.package} disabled={disabled} onChange={(e) => onChange(setFormation(drawing, changePackage(formation, e.target.value as PackageId)))}>
            {PACKAGE_IDS.map((id) => <option key={id} value={id}>{id}: {packageShort(id)}</option>)}
          </select>
        </label>
      </div>
      <div className="tabs" role="group" aria-label="What dragging on the field does">
        <button type="button" aria-pressed={tool === 'move'} onClick={() => onTool('move')}>Move players</button>
        <button type="button" aria-pressed={tool === 'routes'} onClick={() => onTool('routes')}>Draw routes</button>
      </div>
      {tool === 'move' ? (
        <>
          <ul className="how">
            <li><b>Move:</b> drag anyone except the center. Routes move with the player.</li>
            <li><b>Quarterback:</b> stays behind the center to take the snap.</li>
            <li><b>Linemen:</b> slide left and right along the line.</li>
          </ul>
          {problem && <p className="note">In a real game this is a penalty: {problem}. You can still run it here.</p>}
        </>
      ) : (
        <ul className="how">
          <li><b>Preset route:</b> pick one from the menu next to a player below.</li>
          <li><b>Your own route:</b> drag from {receivers.slice(0, -1).join(', ')} or {receivers.at(-1)}.</li>
          <li><b>Handoff:</b> drag from QB onto a teammate, then drag that player's path.</li>
          <li><b>Rollout or keeper:</b> drag from QB into open space.</li>
          <li><b>Straight lines:</b> click a player, then click spots on the field.</li>
        </ul>
      )}
      <table>
        <tbody>
          {SKILL_IDS.map((id) => (
            <tr key={id}>
              <th scope="row">{label(id)}</th>
              <td>{playerName(formation, id)}</td>
              <td>
                {id === 'QB' ? quarterbackJob : (
                  <RouteSelect drawing={drawing} id={id} disabled={disabled} onPick={(pick) => onChange(setPreset(drawing, id, pick))} />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <ReadsEditor drawing={drawing} onChange={onChange} disabled={disabled} />
      <div className="draw-actions">
        <button type="button" disabled={disabled} onClick={() => onChange(mirror(drawing))}>Flip left and right</button>
        <button type="button" onClick={() => onChange(clearRoutes(drawing))} disabled={disabled || !hasDrawing(drawing)}>Clear routes</button>
      </div>
    </div>
  );
}
