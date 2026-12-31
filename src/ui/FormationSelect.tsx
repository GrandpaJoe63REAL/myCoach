import { FORMATIONS, PACKAGE_IDS, PACKAGES } from '../game/formations';
import type { Formation } from '../game/types';

/** Every formation, grouped by who is on the field. */
export function FormationSelect({ formation, onSelect, disabled }: { formation: Formation; onSelect: (f: Formation) => void; disabled?: boolean }) {
  const custom = !FORMATIONS.some((f) => f.id === formation.id);
  return (
    <label className="pick">
      <span>Formation</span>
      <select value={formation.id} disabled={disabled} onChange={(e) => onSelect(FORMATIONS.find((f) => f.id === e.target.value)!)}>
        {custom && <option value={formation.id} disabled>{formation.name}</option>}
        {PACKAGE_IDS.map((id) => {
          const group = FORMATIONS.filter((f) => f.package === id);
          return group.length > 0 && (
            <optgroup key={id} label={`${id}: ${PACKAGES[id].name}`}>
              {group.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </optgroup>
          );
        })}
      </select>
    </label>
  );
}
