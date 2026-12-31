import type { DefenseCall, DefenseId, Formation, Play, SkillId, Vec } from './types';
import { dist, turnAngle } from './geometry';
import { isBack, labelOf, RECEIVER_IDS } from './formations';

/** What the defense has to show before the snap for an alert to come alive. A disguise can fool it. */
export type AlertLook = 'none-high' | 'one-high' | 'two-high' | 'press' | 'soft';

/** A receiver the QB checks before anyone else, but only against one look. */
export interface Alert {
  id: SkillId;
  look: AlertLook;
}

export const ALERT_LOOKS: AlertLook[] = ['none-high', 'one-high', 'two-high', 'press', 'soft'];
export const LOOK_NAME: Record<AlertLook, string> = {
  'none-high': 'no safety is deep', 'one-high': 'one safety is deep', 'two-high': 'two safeties are deep',
  press: 'his man is up close', soft: 'his man is backed off',
};

const DEEP_SAFETY = 9;
const PRESS = 4.4;
const SOFT = 6.5;
/** A defender farther to the side than this is not covering him. */
const ACROSS = 6;

/** Who the QB can throw to on this play. */
const targets = (routes: Play['routes']): SkillId[] => RECEIVER_IDS.filter((id) => routes[id]?.length);

/** How far a player runs before he can catch the ball: to his last sharp cut, or a few steps on a straight route. */
function runsBeforeOpen(f: Formation, id: SkillId, routes: Play['routes']): number {
  const path: Vec[] = [f.spots[id], ...routes[id]!];
  let run = 0;
  let toCut = 0;
  for (let i = 1; i < path.length; i++) {
    run += dist(path[i - 1], path[i]);
    if (turnAngle(path, i) > 30) toCut = run;
  }
  return toCut || Math.min(run, 9);
}

/** An order that makes sense for any set of routes: whoever comes open first, with backs as the last resort. */
export function suggestReads(f: Formation, routes: Play['routes']): SkillId[] {
  const wait = (id: SkillId) => runsBeforeOpen(f, id, routes) + (isBack(f, id) ? 100 : 0);
  return targets(routes).sort((a, b) => wait(a) - wait(b));
}

/** The chosen order, without players who have no route any more, and with new ones added at the end. */
export function readsOf(play: Pick<Play, 'formation' | 'routes' | 'reads' | 'carrier'>): SkillId[] {
  if (play.carrier) return [];
  const chosen = (play.reads ?? []).filter((id) => play.routes[id]?.length);
  return [...chosen, ...suggestReads(play.formation, play.routes).filter((id) => !chosen.includes(id))];
}

export const alertOf = (play: Pick<Play, 'routes' | 'alert' | 'carrier'>): Alert | null =>
  (!play.carrier && play.alert && play.routes[play.alert.id]?.length ? play.alert : null);

/** Whether the defense is showing the look the alert is waiting for. Uses only what the player can see. */
export function alertIsOn({ id, look }: Alert, f: Formation, call: DefenseCall): boolean {
  if (look === 'press' || look === 'soft') {
    const { x } = f.spots[id];
    const [over] = (Object.keys(call.look) as DefenseId[]).filter((d) => !/^D[ET]/.test(d) && Math.abs(call.look[d].x - x) <= ACROSS)
      .sort((a, b) => dist(call.look[a], f.spots[id]) - dist(call.look[b], f.spots[id]));
    const cushion = over ? call.look[over].y : Infinity;
    return look === 'press' ? cushion <= PRESS : cushion >= SOFT;
  }
  const deep = [call.look.FS, call.look.SS].filter((s) => s.y >= DEEP_SAFETY).length;
  return deep === { 'none-high': 0, 'one-high': 1, 'two-high': 2 }[look];
}

/** The order the QB really goes in on this snap. An alert goes first when its look is there, and last when it isn't. */
export function progression(play: Play, call: DefenseCall): { order: SkillId[]; alert: SkillId | null } {
  const reads = readsOf(play);
  const alert = alertOf(play);
  if (!alert) return { order: reads, alert: null };
  const rest = reads.filter((id) => id !== alert.id);
  return alertIsOn(alert, play.formation, call) ? { order: [alert.id, ...rest], alert: alert.id } : { order: [...rest, alert.id], alert: null };
}

/** The whole order with one player moved up or down a place. */
export function moveRead(reads: SkillId[], id: SkillId, by: -1 | 1): SkillId[] {
  const from = reads.indexOf(id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= reads.length) return reads;
  const next = [...reads];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}

/** "X, then H, then TE. Alert: Z if no safety is deep." Empty for runs. */
export function readsText(play: Play): string {
  const alert = alertOf(play);
  const name = (id: SkillId) => labelOf(play.formation, id);
  const reads = readsOf(play).filter((id) => id !== alert?.id).map(name);
  if (!reads.length && !alert) return '';
  const order = reads.length ? `QB reads ${reads.join(', then ')}.` : '';
  return `${order}${alert ? ` Alert: ${name(alert.id)} if ${LOOK_NAME[alert.look]}.` : ''}`.trim();
}
