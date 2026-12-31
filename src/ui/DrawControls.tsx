import type { Drawing } from '../game/customPlay';
import { SKILL_NAME } from '../game/explain';
import { SKILL_IDS } from '../game/playbook';

export function DrawControls({ drawing, onClear }: { drawing: Drawing; onClear: () => void }) {
  const { paths, handoffTo } = drawing;
  const empty = !handoffTo && Object.keys(paths).length === 0;
  const jobOf = (id: (typeof SKILL_IDS)[number]) => {
    if (id === 'QB') {
      if (handoffTo) return `Hands off to ${handoffTo}`;
      if (!paths.QB) return 'Drops back to pass';
      return paths.QB[paths.QB.length - 1].y > 0.5 ? 'Keeps it and runs' : 'Rolls out to pass';
    }
    if (handoffTo === id) return paths[id] ? 'Runs with the ball' : 'Runs straight ahead';
    return paths[id] ? 'Runs a route' : 'Blocks';
  };
  return (
    <div className="draw">
      <ul className="how">
        <li><b>Route:</b> drag from RB, X, H, Z or TE.</li>
        <li><b>Handoff:</b> drag from QB onto a teammate, then drag that player's path.</li>
        <li><b>Rollout or keeper:</b> drag from QB into open space.</li>
        <li><b>Straight lines:</b> click a player, then click spots on the field.</li>
      </ul>
      <table>
        <tbody>
          {SKILL_IDS.map((id) => (
            <tr key={id}><th scope="row">{id}</th><td>{SKILL_NAME[id]}</td><td>{jobOf(id)}</td></tr>
          ))}
        </tbody>
      </table>
      <button type="button" onClick={onClear} disabled={empty}>Clear routes</button>
    </div>
  );
}
