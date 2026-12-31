import type { Drawing } from '../game/customPlay';
import { labelOf } from '../game/formations';
import { ROUTE_TREES, samePick, TREE_NAME, treeFor, type PresetPick, type PresetRoute, type Side, type TreeId } from '../game/routeTree';
import type { SkillId } from '../game/types';

interface Props {
  drawing: Drawing;
  id: SkillId;
  disabled: boolean;
  onPick: (pick: PresetPick | null) => void;
}

interface Group {
  label: string;
  picks: { pick: PresetPick; route: PresetRoute }[];
}

const deepest = (route: PresetRoute) => Math.max(...route.points.map(([, y]) => y));

/** Backs can go to either side. Everyone else has more routes, so theirs are grouped by depth. */
function groupsFor(tree: TreeId): Group[] {
  const routes = ROUTE_TREES[tree];
  if (tree === 'back') {
    return (['left', 'right'] as Side[]).map((side) => ({
      label: `To the ${side}`, picks: routes.map((route) => ({ route, pick: { tree, name: route.name, side } })),
    }));
  }
  const between = (label: string, from: number, to: number): Group => ({
    label, picks: routes.filter((x) => deepest(x) >= from && deepest(x) < to).map((route) => ({ route, pick: { tree, name: route.name } })),
  });
  return [between('Short', -20, 8), between('Medium', 8, 15.5), between('Deep', 15.5, 99)];
}

/** The menu of preset routes for one player. It also shows when a route was drawn by hand. */
export function RouteSelect({ drawing, id, disabled, onPick }: Props) {
  const { formation, paths, presets, handoffTo } = drawing;
  const tree = treeFor(formation, id);
  const groups = groupsFor(tree);
  const all = groups.flatMap((g) => g.picks);
  const current = presets[id];
  const at = all.findIndex(({ pick }) => samePick(pick, current));
  // The value stands for something the menu can't pick: the ball, a hand-drawn route, or a route kept from another spot.
  const other = handoffTo === id ? (paths[id] ? 'Runs with the ball' : 'Runs straight ahead')
    : current && at < 0 ? `${current.name} (${TREE_NAME[current.tree]} route)`
    : paths[id] && !current ? 'Drawn by hand' : null;
  return (
    <select
      className="route-pick" aria-label={`Route for ${labelOf(formation, id)}`} disabled={disabled}
      value={other ? 'other' : at >= 0 ? at : ''}
      onChange={(e) => onPick(e.target.value === '' ? null : all[Number(e.target.value)].pick)}
    >
      {other && <option value="other" disabled>{other}</option>}
      <option value="">Blocks</option>
      {groups.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.picks.map(({ pick, route }) => <option key={route.name} value={all.findIndex((x) => x.pick === pick)}>{route.name}: {route.about}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
